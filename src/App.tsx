import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Crown,
  Crosshair,
  Gem,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Send,
  Settings,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Star,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  EngineExternalBridge,
  GameCanvas,
  GameplayHudSnapshot,
  ShowcaseSelection,
} from './components/GameCanvas';
import { LeaderboardModal } from './components/LeaderboardModal';
import { PlayerNameGate } from './components/PlayerNameGate';
import { RoomPanel } from './components/RoomPanel';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TouchControls } from './components/TouchControls';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  CAMPAIGN_CONFIG,
  CAMPAIGN_LEVELS,
  CAMPAIGN_WORLDS,
  getLevelById,
  getWorldById,
} from './game/campaign';
import {
  GUARDIAN_ROSTER,
  HERO_ROSTER,
  HeroId,
  getGuardianById,
  getHeroById,
} from './game/characters';
import {
  ChatMessage,
  MultiplayerClient,
  RealtimeConnectionStatus,
  RoomSnapshot,
  submitLeaderboardScore,
} from './game/multiplayer';
import {
  CampaignSaveData,
  GraphicsQuality,
  computeLevelStars,
  formatRunTime,
  generateDeviceId,
  getCampaignProgressPercent,
  getWorldCompletedCount,
  getWorldProgressPercent,
  loadCampaignSave,
  recordLevelCompletion,
  recordLevelStats,
  saveCampaignData,
} from './game/save';
import { GameSfx, MysticAudioEngine } from './diorama/audio';

type Screen =
  | 'menu'
  | 'worlds'
  | 'levels'
  | 'characters'
  | 'play'
  | 'level-complete'
  | 'world-complete'
  | 'campaign-victory';

export default function App() {
  const [save, setSave] = useState<CampaignSaveData>(() => loadCampaignSave());
  const [screen, setScreen] = useState<Screen>('menu');
  const [selectedWorldId, setSelectedWorldId] = useState<number>(1);
  const [activeLevelId, setActiveLevelId] = useState<number>(1);
  const [levelRunId, setLevelRunId] = useState<number>(0);
  const [paused, setPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inviteJoinCode, setInviteJoinCode] = useState<string>('');
  const [lastRunStats, setLastRunStats] = useState<{
    elapsedMs: number;
    deaths: number;
    stars: 1 | 2 | 3;
    isNewBestTime: boolean;
  } | null>(null);

  const [showcase, setShowcase] = useState<ShowcaseSelection>({
    kind: 'hero',
    id: 'lyra',
    anim: 'idle',
  });
  const [showcaseView, setShowcaseView] = useState<'3d' | 'sheet'>('3d');
  const [showcaseExpression, setShowcaseExpression] = useState<string | null>(null);
  const showcaseExprTimerRef = useRef<number | null>(null);
  const handleShowcaseReaction = useCallback((expr: string) => {
    const label = expr.charAt(0).toUpperCase() + expr.slice(1);
    setShowcase((prev) =>
      prev.anim.startsWith('death-') || prev.anim === 'defeat' ? { ...prev, anim: 'idle' } : prev
    );
    setShowcaseExpression(label);
    if (showcaseExprTimerRef.current !== null) window.clearTimeout(showcaseExprTimerRef.current);
    showcaseExprTimerRef.current = window.setTimeout(() => setShowcaseExpression(null), 1350);
  }, []);

  const [hud, setHud] = useState<GameplayHudSnapshot | null>(null);
  const audioRef = useRef<MysticAudioEngine | null>(null);
  const bridgeRef = useRef<EngineExternalBridge | null>(null);
  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;
  const prevRoomMemberIdsRef = useRef<Set<string>>(new Set());
  const activeLevelIdRef = useRef<number>(1);
  activeLevelIdRef.current = activeLevelId;

  // Real-time multiplayer room, chat & microphone voice state
  const mpRef = useRef<MultiplayerClient | null>(null);
  const [roomPanelOpen, setRoomPanelOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const chatDrawerOpenRef = useRef(false);
  chatDrawerOpenRef.current = chatDrawerOpen;
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardLevelId, setLeaderboardLevelId] = useState(1);
  const [kickedNotice, setKickedNotice] = useState<string | null>(null);
  const [hudChatInput, setHudChatInput] = useState('');
  const [mpConnected, setMpConnected] = useState(false);
  const [mpStatus, setMpStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [passwordChallenge, setPasswordChallenge] = useState<{
    roomName: string;
    roomCode?: string;
    error: string;
  } | null>(null);
  const [roomPending, setRoomPending] = useState<'create' | 'join' | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const playerName = save.player.playerName ?? '';
  const [deviceId] = useState<string>(() => save.player.deviceId || generateDeviceId());
  const [micEnabled, setMicEnabled] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  useEffect(() => {
    const engine = new MysticAudioEngine();
    engine.setMusicVolume(save.player.musicVolume ?? 0.7);
    engine.setSfxVolume(save.player.sfxVolume ?? 0.9);
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  // Auto-open Join Room if opened via shareable ?room=CODE invite link
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (code.length >= 4) {
        setInviteJoinCode(code);
        setRoomPanelOpen(true);
      }
    } catch {
      // Ignore malformed query string
    }
  }, []);

  const preRoomSoundRef = useRef<boolean | null>(null);
  const inRoomRef = useRef(false);
  const seenChatRef = useRef<
    Array<{ id: string; senderId: string; text: string; system: boolean; timestamp: number }>
  >([]);

  useEffect(() => {
    const engine = audioRef.current;
    if (!engine) return;
    const isInRoom = Boolean(room);
    if (isInRoom && !inRoomRef.current) {
      preRoomSoundRef.current = engine.isRunning();
      engine.setRoomAudioMode(true);
      if (!engine.isRunning()) {
        engine.start();
        setSoundEnabled(true);
      }
    } else if (!isInRoom && inRoomRef.current) {
      engine.setRoomAudioMode(false);
      if (preRoomSoundRef.current === false && engine.isRunning()) {
        engine.stop();
        setSoundEnabled(false);
      }
      preRoomSoundRef.current = null;
    }
    inRoomRef.current = isInRoom;
  }, [room]);

  const playSfx = useCallback((kind: GameSfx) => {
    audioRef.current?.playSfx(kind);
  }, []);

  const toggleSound = useCallback(() => {
    const engine = audioRef.current;
    if (!engine) return;
    setSoundEnabled(engine.toggle());
  }, []);

  const updateSave = useCallback((updater: (prev: CampaignSaveData) => CampaignSaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveCampaignData(next);
      return next;
    });
  }, []);

  const startLevelLocal = useCallback((levelId: number, keepProgress = false) => {
    const lvl = getLevelById(levelId);
    if (!lvl) return;
    if (keepProgress) {
      bridgeRef.current?.prepareRespawnKeepProgress();
    } else {
      bridgeRef.current?.clearLevelProgress();
    }
    setActiveLevelId(levelId);
    setSelectedWorldId(lvl.worldId);
    setLevelRunId((r) => r + 1);
    setPaused(false);
    setHud(null);
    setScreen('play');
  }, []);

  const startLevel = useCallback(
    (levelId: number) => {
      const lvl = getLevelById(levelId);
      if (!lvl) return;
      if (!room && !save.campaign.unlockedLevels.includes(levelId)) return;
      if (room && levelId > room.maxUnlockedLevel) return;
      if (room && selfId && room.hostId === selfId) {
        mpRef.current?.startRoom(levelId);
        return;
      }
      if (room) return;
      startLevelLocal(levelId);
    },
    [room, selfId, save.campaign.unlockedLevels, startLevelLocal]
  );

  // Initialize real WebSocket MultiplayerClient once
  useEffect(() => {
    const client = new MultiplayerClient();
    mpRef.current = client;
    client.setCallbacks({
      onConnectionChange: (c, st) => {
        setMpConnected(c);
        setMpStatus(st);
      },
      onRoomUpdate: (nextRoom, sid) => {
        setRoom(nextRoom);
        if (sid) setSelfId(sid);
        if (!nextRoom) {
          prevRoomMemberIdsRef.current.clear();
          seenChatRef.current = [];
          bridgeRef.current?.clearRemotePlayers();
          setChat([]);
          setChatDrawerOpen(false);
          setUnreadChatCount(0);
        } else {
          setRoomError(null);
          setPasswordChallenge(null);
          const nextIds = new Set(nextRoom.members.map((m) => m.id));
          prevRoomMemberIdsRef.current.forEach((oldId) => {
            if (!nextIds.has(oldId)) {
              bridgeRef.current?.removeRemotePlayer(oldId);
            }
          });
          prevRoomMemberIdsRef.current = nextIds;
          nextRoom.members.forEach((m) => {
            if (m.id !== sid && m.state) {
              bridgeRef.current?.updateRemotePlayer(m.id, m.name, m.state);
            }
          });
        }
      },
      onRoomStarted: (_nextRoom, levelId) => {
        playSfx('roomJoin');
        setRoomPanelOpen(false);
        setKickedNotice(null);
        startLevelLocal(levelId);
      },
      onRoomResumed: () => {
        setRoomError(null);
        setKickedNotice(null);
      },
      onKicked: (msg) => {
        setRoomError(msg);
        setKickedNotice(msg);
        setChatDrawerOpen(false);
        setUnreadChatCount(0);
        setRoomPanelOpen(true);
      },
      onRoomError: (msg) => setRoomError(msg),
      onPasswordRequired: (info) => {
        setRoomError(null);
        setPasswordChallenge(info);
      },
      onPendingChange: (p) => setRoomPending(p),
      onChatHistory: (msgs) => {
        const deduped: ChatMessage[] = [];
        const seenIds = new Set<string>();
        for (const m of msgs) {
          if (seenIds.has(m.id)) continue;
          seenIds.add(m.id);
          deduped.push(m);
        }
        const trimmed = deduped.slice(-80);
        seenChatRef.current = trimmed.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          text: m.text,
          system: Boolean(m.system),
          timestamp: m.timestamp,
        }));
        setChat(trimmed);
      },
      onChatMessage: (msg) => {
        const isDuplicate = seenChatRef.current.some(
          (m) =>
            m.id === msg.id ||
            (m.senderId === msg.senderId &&
              m.text === msg.text &&
              m.system === Boolean(msg.system) &&
              Math.abs(m.timestamp - msg.timestamp) < 4000)
        );
        if (isDuplicate) return;
        seenChatRef.current = [
          ...seenChatRef.current.slice(-79),
          {
            id: msg.id,
            senderId: msg.senderId,
            text: msg.text,
            system: Boolean(msg.system),
            timestamp: msg.timestamp,
          },
        ];
        setChat((prev) => [...prev.slice(-79), msg]);
        if (!msg.system) {
          playSfx('chatMsg');
          if (!chatDrawerOpenRef.current) {
            setUnreadChatCount((c) => Math.min(99, c + 1));
          }
        }
      },
      onPlayerState: (pid, name, state) => {
        if (pid === client.getSelfId()) return;
        bridgeRef.current?.updateRemotePlayer(pid, name, state);
      },
      onPlayerShoot: (evt) => {
        bridgeRef.current?.pushRemoteShot(evt);
      },
      onWorldEvent: (evt) => {
        bridgeRef.current?.pushWorldEvent(evt);
      },
      onLevelRestart: (evt) => {
        if (screenRef.current !== 'play') return;
        setPaused(false);
        setRoomPanelOpen(false);
        if (evt.levelId !== activeLevelIdRef.current) {
          startLevelLocal(evt.levelId, true);
          return;
        }
        bridgeRef.current?.triggerExternalDeath(evt.victimName, evt.cause, evt.deathKind);
      },
      onLevelComplete: (lvlId) => {
        const lvl = getLevelById(lvlId);
        if (!lvl) return;
        if (lvl.id === 20) {
          playSfx('campaignVictory');
          setScreen('campaign-victory');
        } else if (lvl.guardianId) {
          playSfx('worldUnlock');
          setScreen('world-complete');
        } else {
          playSfx('levelComplete');
          setScreen('level-complete');
        }
      },
      onMicStateChange: (enabled, muted, speaking, err) => {
        setMicEnabled(enabled);
        setMicMuted(muted);
        setLocalSpeaking(speaking);
        setMicError(err);
      },
    });
    return () => {
      client.dispose();
      mpRef.current = null;
    };
  }, [playSfx, startLevelLocal]);

  // Attempt seamless room reconnect after a refresh/brief drop once name is available.
  const resumedOnceRef = useRef(false);
  useEffect(() => {
    if (resumedOnceRef.current || !save.player.playerName) return;
    resumedOnceRef.current = true;
    mpRef.current?.tryResumeRoom();
  }, [save.player.playerName]);

  // Solo players never need a realtime connection, so connect on first use.
  useEffect(() => {
    if (roomPanelOpen) mpRef.current?.connect();
  }, [roomPanelOpen]);

  const handleLevelComplete = useCallback(
    (
      collected: GameplayHudSnapshot['collectedIds'],
      runStats: { elapsedMs: number; deaths: number }
    ) => {
      const lvl = getLevelById(activeLevelId);
      if (!lvl) return;

      const collectiblesCount =
        collected.snowflakes.length + collected.gems.length + collected.stars.length;
      const earnedStars = computeLevelStars(
        runStats.elapsedMs / 1000,
        Boolean(lvl.guardianId),
        runStats.deaths,
        collectiblesCount
      );
      const prevBest = save.levelStats?.[String(activeLevelId)];
      const isNewBestTime = !prevBest || runStats.elapsedMs < prevBest.bestTimeMs;
      setLastRunStats({
        elapsedMs: runStats.elapsedMs,
        deaths: runStats.deaths,
        stars: earnedStars,
        isNewBestTime,
      });

      setSave((prev) => {
        let next = recordLevelCompletion(prev, activeLevelId);
        next = {
          ...next,
          collectibles: {
            snowflakes: Array.from(
              new Set([...next.collectibles.snowflakes, ...collected.snowflakes])
            ),
            gems: Array.from(new Set([...next.collectibles.gems, ...collected.gems])),
            stars: Array.from(new Set([...next.collectibles.stars, ...collected.stars])),
            surprises: Array.from(
              new Set([...next.collectibles.surprises, ...collected.surprises])
            ),
          },
        };
        const recorded = recordLevelStats(next, activeLevelId, runStats.elapsedMs, earnedStars);
        next = recorded.next;
        saveCampaignData(next);
        return next;
      });

      if (room) {
        mpRef.current?.sendLevelComplete(lvl.id);
      }

      if (playerName.trim().length >= 2) {
        submitLeaderboardScore({
          levelId: lvl.id,
          mode: room ? 'coop' : 'solo',
          roomCode: room?.code,
          playerName: playerName.trim(),
          heroId: save.player.selectedHero,
          elapsedMs: runStats.elapsedMs,
          deaths: runStats.deaths,
          stars: earnedStars,
          members: room ? room.members.map((m) => m.name) : [playerName.trim()],
        });
      }

      if (lvl.id === 20) {
        playSfx('campaignVictory');
        setScreen('campaign-victory');
      } else if (lvl.guardianId) {
        playSfx('worldUnlock');
        setScreen('world-complete');
      } else {
        playSfx('levelComplete');
        setScreen('level-complete');
      }
    },
    [activeLevelId, playSfx, playerName, room, save.levelStats, save.player.selectedHero]
  );

  const handlePlayerDied = useCallback(
    (cause: string, deathKind: 'death-crush' | 'death-blast' | 'death-fall') => {
      if (!room || screenRef.current !== 'play') return;
      mpRef.current?.sendPlayerDied(cause, deathKind);
    },
    [room]
  );

  const handleHeroChange = useCallback(
    (heroId: HeroId) => {
      updateSave((prev) => ({
        ...prev,
        player: { ...prev.player, selectedHero: heroId },
      }));
      mpRef.current?.updateHero(heroId);
    },
    [updateSave]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key !== 'Escape' || roomPanelOpen || settingsOpen) return;
      if (screen === 'play') {
        setPaused((p) => !p);
      } else if (screen === 'levels') {
        setScreen('worlds');
      } else if (screen === 'worlds' || screen === 'characters') {
        setScreen('menu');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, roomPanelOpen, settingsOpen]);

  const activeLevel = getLevelById(activeLevelId);
  const selectedWorld = getWorldById(selectedWorldId);
  const campaignPct = getCampaignProgressPercent(save);
  const engineMode =
    screen === 'characters'
      ? 'showcase'
      : screen === 'play' ||
          screen === 'level-complete' ||
          screen === 'world-complete' ||
          screen === 'campaign-victory'
        ? 'play'
        : 'menu';

  const currentHero = getHeroById(save.player.selectedHero);
  const showcaseHero =
    showcase.kind === 'hero' ? getHeroById(showcase.id as HeroId) : null;
  const showcaseGuardian =
    showcase.kind === 'guardian'
      ? getGuardianById(showcase.id as (typeof GUARDIAN_ROSTER)[number]['id'])
      : null;

  const crystalsRestored = CAMPAIGN_WORLDS.filter(
    (w) => save.worlds[w.key].crystalCollected
  ).length;

  const handleHudChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = hudChatInput.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 240);
    if (!t) return;
    if (mpRef.current?.sendChat(t)) {
      setHudChatInput('');
      setRoomError(null);
    }
  };

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#050b19] text-slate-100 select-none">
      <OfflineIndicator />
      {/* Persistent full-viewport 3D WebGL Engine */}
      <GameCanvas
        mode={engineMode}
        selectedHero={save.player.selectedHero}
        coopHero={save.player.coopHero}
        coopEnabled={false}
        playerName={playerName}
        inRoom={Boolean(room)}
        localSpeaking={localSpeaking}
        showcase={showcase}
        activeLevel={activeLevel}
        paused={paused}
        renderPaused={roomPanelOpen || settingsOpen || leaderboardOpen}
        graphicsQuality={save.player.graphicsQuality ?? 'high'}
        autoFollowCamera={save.player.autoFollowCamera ?? true}
        levelRunId={levelRunId}
        bridgeRef={bridgeRef}
        onHudUpdate={setHud}
        onLevelComplete={handleLevelComplete}
        onPlayerDied={handlePlayerDied}
        onLocalState={(st) => mpRef.current?.sendPlayerState(st)}
        onLocalShoot={(sh) => mpRef.current?.sendShoot(sh)}
        onLocalWorldEvent={(kind, id, value) => mpRef.current?.sendWorldEvent(kind, id, value)}
        onSfx={playSfx}
        onShowcaseReaction={handleShowcaseReaction}
      />

      {/* Global Top Sound & Settings Controls */}
      {screen !== 'play' && (
        <div className="fixed right-6 top-6 z-30 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-[#091226]/90 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-300/40 hover:text-white"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>
          <button
            type="button"
            onClick={toggleSound}
            aria-label="Toggle sound"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-[#091226]/90 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-300/40 hover:text-white"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
          </button>
        </div>
      )}

      {/* ======================== 1. MAIN MENU ======================== */}
      {screen === 'menu' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
          <div className="max-w-lg">
            <h1 className="font-display text-4xl font-semibold tracking-wide text-white drop-shadow-[0_4px_18px_rgba(4,9,24,0.85)] sm:text-5xl">
              Pepelo-Snowy Adventure
            </h1>
            <p className="mt-2 text-sm text-cyan-100/85">
              4 Worlds · 20 Brutal Levels · Crushing Walls · Live Multiplayer & Voice
            </p>
            <div className="mt-3 text-xs text-slate-300/80 tabular-nums">
              Player: <span className="font-medium text-cyan-200">{playerName || '—'}</span> · Progress: {save.campaign.completedLevels.length} / {CAMPAIGN_CONFIG.totalLevels} levels ({campaignPct}%) · Hero: {currentHero.name} · Crystals: {crystalsRestored} / 4
            </div>
          </div>

          <div className="pointer-events-auto flex max-w-3xl flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => startLevel(save.campaign.currentLevel)}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>
                {save.campaign.completedLevels.length === 0
                  ? 'Start Campaign'
                  : save.campaign.campaignCompleted
                    ? 'Replay Level 20'
                    : `Continue Level ${save.campaign.currentLevel}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setRoomPanelOpen(true)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap ${
                room
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                  : 'border-cyan-300/40 bg-[#0c1c3b]/95 text-cyan-100 hover:border-cyan-300'
              }`}
            >
              <Radio className="h-4 w-4 text-cyan-300" />
              <span>
                {room
                  ? `${room.name || 'Room'} · ${room.code} (${room.members.length}/${room.maxMembers})`
                  : 'Online Rooms'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setScreen('worlds')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300/25 bg-[#091226]/92 px-4 py-3 text-sm font-medium text-slate-100 transition-colors hover:border-cyan-300/50 hover:text-white whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-cyan-300" />
              <span>Worlds & Levels</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowcaseView('3d');
                setShowcase({ kind: 'hero', id: save.player.selectedHero, anim: 'idle' });
                setScreen('characters');
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300/25 bg-[#091226]/92 px-4 py-3 text-sm font-medium text-slate-100 transition-colors hover:border-violet-300/50 hover:text-white whitespace-nowrap"
            >
              <Shield className="h-4 w-4 text-violet-300" />
              <span>Characters & Guardians</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (room) {
                  mpRef.current?.leaveRoom();
                }
                startLevelLocal(save.campaign.currentLevel);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/35 bg-[#091226]/92 px-4 py-3 text-sm font-medium text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-[#0d1d3a] whitespace-nowrap"
            >
              <Users className="h-4 w-4 text-cyan-300/90" />
              <span>1P Solo</span>
            </button>

            <PWAInstallButton />
          </div>
        </div>
      )}

      {/* ======================== 2. CHARACTERS & GUARDIANS 3D STUDIO ======================== */}
      {screen === 'characters' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
          <div className="pointer-events-auto flex items-center justify-between gap-3 pr-24 sm:pr-44">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-[#091226]/90 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-300/40 hover:text-white whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to Menu</span>
            </button>

            <div className="flex items-center gap-3">
              {showcase.kind === 'hero' && (
                <div className="flex items-center gap-1 rounded-lg border border-slate-400/20 bg-[#091226]/92 p-1">
                  <button
                    type="button"
                    onClick={() => setShowcaseView('3d')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      showcaseView === '3d'
                        ? 'bg-cyan-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    3D Model
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowcaseView('sheet')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      showcaseView === 'sheet'
                        ? 'bg-cyan-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Sheet
                  </button>
                </div>
              )}
              <div className="hidden text-right md:block">
                <h2 className="font-display text-lg font-medium text-white">
                  Characters & Guardians
                </h2>
                <p className="text-[11px] text-slate-300/85">
                  {showcase.kind === 'hero' && showcaseView === 'sheet'
                    ? 'Front · Side · Back · 3/4 Pose'
                    : showcaseExpression
                      ? `Reaction: ${showcaseExpression} · Tap again!`
                      : 'Tap character to animate · Drag to rotate'}
                </p>
              </div>
            </div>
          </div>

          {showcaseHero && showcaseView === 'sheet' && (
            <div className="pointer-events-auto my-3 flex min-h-0 flex-1 items-center justify-center rounded-2xl border border-slate-400/20 bg-[#050b19]/92 p-3 sm:p-5">
              <img
                src={showcaseHero.turnaroundUrl}
                alt={`${showcaseHero.name} character turnaround reference sheet`}
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full rounded-xl border border-slate-400/20 object-contain"
              />
            </div>
          )}

          <div className="pointer-events-auto mx-auto flex max-h-[36dvh] w-full max-w-5xl flex-col gap-2 overflow-y-auto rounded-2xl border border-slate-400/20 bg-[#091226]/92 p-3 sm:p-3.5 backdrop-blur-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/15 pb-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-slate-400">Heroes:</span>
                {HERO_ROSTER.map((h) => {
                  const active = showcase.kind === 'hero' && showcase.id === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setShowcaseView('3d');
                        setShowcase({ kind: 'hero', id: h.id, anim: 'idle' });
                        window.setTimeout(() => bridgeRef.current?.triggerShowcaseReaction(), 80);
                      }}
                      className={`inline-flex items-center gap-2 rounded-lg py-1 pl-1 pr-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-cyan-400/25 text-cyan-100 ring-1 ring-cyan-400/50'
                          : 'bg-[#050b18] text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="relative h-7 w-7 overflow-hidden rounded-md border border-slate-400/25 bg-[#091226] shrink-0">
                        <img
                          src={h.turnaroundUrl}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="absolute -left-[27%] -top-[18%] h-[340%] w-auto max-w-none"
                        />
                      </span>
                      <span>{h.name}</span>
                    </button>
                  );
                })}
                <span className="ml-2 mr-1.5 text-xs text-slate-400">Guardians:</span>
                {GUARDIAN_ROSTER.map((g) => {
                  const active = showcase.kind === 'guardian' && showcase.id === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setShowcaseView('3d');
                        setShowcase({ kind: 'guardian', id: g.id, anim: 'idle' });
                        window.setTimeout(() => bridgeRef.current?.triggerShowcaseReaction(), 80);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-violet-400/25 text-violet-100 ring-1 ring-violet-400/50'
                          : 'bg-[#050b18] text-slate-300 hover:text-white'
                      }`}
                    >
                      {g.name}
                    </button>
                  );
                })}
              </div>

              {/* Expressive Animation Preview Bar */}
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#050b18] p-1">
                {(showcase.kind === 'guardian'
                  ? (['idle', 'telegraph', 'attack', 'vulnerable'] as const)
                  : (['idle', 'walk', 'run', 'shoot', 'jump', 'death-crush', 'death-blast', 'celebrate'] as const)
                ).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      if (showcaseView === 'sheet') setShowcaseView('3d');
                      setShowcase((prev) => ({ ...prev, anim: a }));
                    }}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      showcase.anim === a && (showcase.kind === 'guardian' || showcaseView === '3d')
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {a === 'death-crush'
                      ? 'Crush'
                      : a === 'death-blast'
                        ? 'Blast'
                        : a === 'telegraph'
                          ? 'Charge'
                          : a.charAt(0).toUpperCase() + a.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {showcaseHero && (
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="max-w-2xl">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="font-display text-lg font-medium text-white">
                      {showcaseHero.name}
                    </h3>
                    <span className="text-xs text-cyan-300">{showcaseHero.title}</span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="text-xs text-slate-400">{showcaseHero.role}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    {showcaseHero.description}
                  </p>
                  <p className="mt-1 text-xs text-cyan-100/80">
                    Ability: {showcaseHero.abilityName} — {showcaseHero.abilitySummary}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (showcaseView === 'sheet') setShowcaseView('3d');
                      bridgeRef.current?.triggerShowcaseReaction();
                    }}
                    className="rounded-lg border border-cyan-300/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 whitespace-nowrap"
                  >
                    {showcaseExpression ? `${showcaseExpression}!` : 'Animate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHeroChange(showcaseHero.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      save.player.selectedHero === showcaseHero.id
                        ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                        : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                    }`}
                  >
                    {save.player.selectedHero === showcaseHero.id
                      ? 'Active Player 1'
                      : 'Select as Player 1'}
                  </button>
                </div>
              </div>
            )}

            {showcaseGuardian && (
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="max-w-2xl">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="font-display text-lg font-medium text-white">
                      {showcaseGuardian.name}
                    </h3>
                    <span className="text-xs text-violet-300">{showcaseGuardian.title}</span>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="text-xs text-slate-400 tabular-nums">
                      Level {showcaseGuardian.levelId} · World {showcaseGuardian.worldId}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    {showcaseGuardian.description}
                  </p>
                  <p className="mt-1 text-xs text-cyan-100/80">
                    Encounter: {showcaseGuardian.signatureMechanic} · Reward: {showcaseGuardian.crystalReward}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => bridgeRef.current?.triggerShowcaseReaction()}
                    className="rounded-lg border border-violet-300/35 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-100 transition-colors hover:bg-violet-500/25 whitespace-nowrap"
                  >
                    {showcaseExpression ? `${showcaseExpression}!` : 'Animate'}
                  </button>
                  <button
                    type="button"
                    disabled={!save.campaign.unlockedLevels.includes(showcaseGuardian.levelId)}
                    onClick={() => startLevel(showcaseGuardian.levelId)}
                    className="rounded-lg bg-violet-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-violet-300 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    {save.campaign.unlockedLevels.includes(showcaseGuardian.levelId)
                      ? `Challenge Level ${showcaseGuardian.levelId}`
                      : `Unlock at Level ${showcaseGuardian.levelId}`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================== 3. WORLD SELECTION ======================== */}
      {screen === 'worlds' && (
        <div className="fixed inset-0 z-20 flex flex-col overflow-y-auto bg-[#050b19]/82 p-4 sm:p-8">
          <div className="sticky top-0 z-10 mb-4 flex items-center justify-start pr-28 sm:pr-44">
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/25 bg-[#091226]/95 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-sm transition-colors hover:border-cyan-300/50 hover:text-white whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to Menu</span>
            </button>
          </div>
          <div className="mx-auto my-auto w-full max-w-5xl pb-6">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="font-display text-3xl font-medium text-white">Choose a World</h2>
                <p className="mt-1 text-xs text-slate-300/80 tabular-nums">
                  Campaign Progress: {save.campaign.completedLevels.length} / 20 ({campaignPct}%) · {crystalsRestored} / 4 Winter Crystals restored
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CAMPAIGN_WORLDS.map((w) => {
                const done = getWorldCompletedCount(save, w.key);
                const pct = getWorldProgressPercent(save, w.key);
                const unlocked = Boolean(room) || save.campaign.unlockedLevels.includes(w.startLevel);
                const hasCrystal = save.worlds[w.key].crystalCollected;

                return (
                  <button
                    key={w.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      setSelectedWorldId(w.id);
                      setScreen('levels');
                    }}
                    className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-colors ${
                      unlocked
                        ? 'border-slate-300/20 bg-[#0b152d]/95 hover:border-cyan-300/50'
                        : 'cursor-not-allowed border-slate-700/40 bg-[#070d1c]/80 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                        <span>World {w.id}</span>
                        <span>Levels {w.startLevel}–{w.endLevel}</span>
                      </div>
                      <h3 className="mt-2 font-display text-lg font-medium text-white">{w.name}</h3>
                      <p className="mt-1.5 text-xs text-slate-300/85 leading-relaxed">
                        {w.description}
                      </p>
                    </div>
                    <div className="mt-5 border-t border-slate-400/15 pt-3 text-xs">
                      <div className="flex items-center justify-between text-slate-300 tabular-nums">
                        <span>{done} / 5 levels ({pct}%)</span>
                        {hasCrystal ? (
                          <span className="inline-flex items-center gap-1 text-cyan-300">
                            <Gem className="h-3.5 w-3.5" />
                            Crystal
                          </span>
                        ) : !unlocked ? (
                          <Lock className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <span className="text-slate-400">{w.difficulty}</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================== 4. LEVEL SELECTION ======================== */}
      {screen === 'levels' && (
        <div className="fixed inset-0 z-20 flex flex-col overflow-y-auto bg-[#050b19]/84 p-4 sm:p-8">
          <div className="sticky top-0 z-10 mb-4 flex items-center gap-2 pr-28 sm:pr-44">
            <button
              type="button"
              onClick={() => setScreen('worlds')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/25 bg-[#091226]/95 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-sm transition-colors hover:border-cyan-300/50 hover:text-white whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>All 4 Worlds</span>
            </button>
            <button
              type="button"
              onClick={() => setScreen('menu')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/15 bg-[#091226]/85 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-300/40 hover:text-white whitespace-nowrap shrink-0"
            >
              <span>Menu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLeaderboardLevelId(selectedWorld.startLevel);
                setLeaderboardOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-[#1c1608]/90 px-3 py-2 text-xs font-medium text-amber-200 transition-colors hover:border-amber-300 hover:text-white whitespace-nowrap shrink-0"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Leaderboard</span>
            </button>
          </div>
          <div className="mx-auto my-auto w-full max-w-5xl pb-6">
            <h2 className="font-display text-3xl font-medium text-white">
              World {selectedWorld.id}: {selectedWorld.name}
            </h2>
            <p className="mt-1 text-xs text-slate-300/80 tabular-nums">
              Levels {selectedWorld.startLevel}–{selectedWorld.endLevel} · {getWorldCompletedCount(save, selectedWorld.key)} / 5 completed
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {CAMPAIGN_LEVELS.filter((l) => l.worldId === selectedWorld.id).map((lvl) => {
                const unlocked = Boolean(room) || save.campaign.unlockedLevels.includes(lvl.id);
                const completed = save.campaign.completedLevels.includes(lvl.id);
                const isFinal = Boolean(lvl.isFinalCampaignLevel);
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => startLevel(lvl.id)}
                    className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                      isFinal
                        ? unlocked
                          ? 'border-violet-400/50 bg-[#171233]/95 hover:border-violet-300'
                          : 'border-slate-700/40 bg-[#090d1e]/80 opacity-60'
                        : unlocked
                          ? completed
                            ? 'border-cyan-400/40 bg-[#0c1d36]/95 hover:border-cyan-300'
                            : 'border-slate-300/25 bg-[#0b152d]/95 hover:border-cyan-300/60'
                          : 'cursor-not-allowed border-slate-700/40 bg-[#070d1c]/80 opacity-55'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                        <span>Level {lvl.id}</span>
                        {lvl.guardianId && (
                          <Crown
                            className={`h-3.5 w-3.5 ${isFinal ? 'text-violet-300' : 'text-amber-300'}`}
                          />
                        )}
                      </div>
                      <h3 className="mt-2 font-display text-base font-medium text-white leading-snug">
                        {lvl.name}
                      </h3>
                      <p className="mt-2 text-xs text-slate-300/80 leading-relaxed">
                        {lvl.objectiveSummary}
                      </p>
                    </div>
                    <div className="mt-4 border-t border-slate-400/15 pt-2.5 text-xs">
                      {!unlocked ? (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Lock className="h-3 w-3" />
                          Locked
                        </span>
                      ) : completed ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-0.5">
                            {[1, 2, 3].map((n) => {
                              const earned = (save.levelStats?.[String(lvl.id)]?.bestStars ?? 1) >= n;
                              return (
                                <Star
                                  key={n}
                                  className={`h-3 w-3 ${
                                    earned ? 'fill-amber-300 text-amber-300' : 'text-slate-600'
                                  }`}
                                />
                              );
                            })}
                          </span>
                          <span className="tabular-nums text-cyan-300">
                            {save.levelStats?.[String(lvl.id)]
                              ? formatRunTime(save.levelStats[String(lvl.id)].bestTimeMs)
                              : 'Replay'}
                          </span>
                        </div>
                      ) : isFinal ? (
                        <span className="text-violet-300">Final Guardian</span>
                      ) : (
                        <span className="text-slate-200">Play Level</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ======================== 5. GAMEPLAY HUD ======================== */}
      {screen === 'play' && activeLevel && (
        <>
          <div className="pointer-events-none fixed left-5 right-5 top-5 z-20 flex flex-wrap items-start justify-between gap-4">
            {/* Level & Objective Readout */}
            <div className="rounded-xl border border-slate-400/20 bg-[#091226]/90 px-4 py-2.5">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-sm font-medium text-white">
                  Lv {activeLevel.id}: {activeLevel.name}
                </span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="text-xs text-cyan-200">
                  {getWorldById(activeLevel.worldId).name}
                </span>
              </div>
              {hud && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 tabular-nums">
                  {hud.inSafeZone && (
                    <span className="font-medium text-emerald-300">Safe Start Zone</span>
                  )}
                  {hud.switchesTotal > 0 && (
                    <span className={hud.switchesDone >= hud.switchesTotal ? 'text-emerald-300' : ''}>
                      Switches {hud.switchesDone}/{hud.switchesTotal}
                    </span>
                  )}
                  {hud.targetsTotal > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 ${
                        hud.targetsDone >= hud.targetsTotal ? 'text-emerald-300' : 'text-pink-300'
                      }`}
                    >
                      <Crosshair className="h-3 w-3" />
                      Targets {hud.targetsDone}/{hud.targetsTotal}
                    </span>
                  )}
                  {hud.fragmentsTotal > 0 && (
                    <span className={hud.fragmentsDone >= hud.fragmentsTotal ? 'text-emerald-300' : ''}>
                      Fragments {hud.fragmentsDone}/{hud.fragmentsTotal}
                    </span>
                  )}
                  {hud.blocksTotal > 0 && (
                    <span className={hud.blocksDone >= hud.blocksTotal ? 'text-emerald-300' : ''}>
                      Blocks {Math.min(hud.blocksDone, hud.blocksTotal)}/{hud.blocksTotal}
                    </span>
                  )}
                  {hud.hasTeamBridge && (
                    <span className={hud.bridgeOpen ? 'text-emerald-300' : 'text-sky-300'}>
                      Bridge: {hud.bridgeOpen ? 'Extended' : 'Hold Plate'}
                    </span>
                  )}
                  {hud.hasDoorButton && (
                    <span className={hud.doorOpen ? 'text-emerald-300' : 'text-amber-300'}>
                      Door: {hud.doorOpen ? 'Held Open' : 'Hold Button'}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-cyan-200">
                    <Snowflake className="h-3 w-3" />
                    {hud.snowflakesCollected}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <Timer className="h-3 w-3 text-cyan-300" />
                    {formatRunTime(hud.elapsedSec * 1000)}
                  </span>
                  {hud.deaths > 0 && (
                    <span className="inline-flex items-center gap-1 text-rose-300">
                      <Skull className="h-3 w-3" />
                      {hud.deaths}
                    </span>
                  )}
                  {hud.exitUnlocked && hud.doorOpen && (
                    <span className="font-medium text-cyan-300">Exit Open</span>
                  )}
                </div>
              )}
            </div>

            {/* Guardian Boss Bar */}
            {hud?.boss && (
              <div className="min-w-[260px] rounded-xl border border-violet-400/35 bg-[#110e29]/92 px-4 py-2.5 text-center">
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="font-display font-medium text-white">{hud.boss.name}</span>
                  <span className={hud.boss.shieldUp ? 'text-cyan-300' : 'text-amber-300'}>
                    {hud.boss.stateLabel}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-200"
                    style={{ width: `${(hud.boss.hp / hud.boss.maxHp) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {/* Right HUD Controls: Room, Mic, Chat, Sound, Restart, Pause */}
            <div className="pointer-events-auto flex items-center gap-2">
              {room && (
                <>
                  <button
                    type="button"
                    onClick={() => mpRef.current?.enableMic()}
                    aria-label="Toggle microphone to speak"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      !micEnabled
                        ? 'border-cyan-400/35 bg-[#09152c]/95 text-cyan-100 hover:border-cyan-300'
                        : micMuted
                          ? 'border-amber-400/60 bg-amber-950/85 text-amber-200'
                          : localSpeaking
                            ? 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-[0_0_16px_rgba(52,211,153,0.55)]'
                            : 'border-cyan-300 bg-cyan-400 text-slate-950'
                    }`}
                  >
                    {micEnabled && !micMuted ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    <span>
                      {!micEnabled ? 'Mic' : micMuted ? 'Muted' : localSpeaking ? 'Speaking' : 'Live'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      mpRef.current?.resumeAudioPlayback();
                      setChatDrawerOpen((c) => {
                        const next = !c;
                        if (next) setUnreadChatCount(0);
                        return next;
                      });
                    }}
                    aria-label="Toggle room chat"
                    className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-400/25 bg-[#091226]/90 px-2.5 py-2 text-xs font-medium text-slate-100 hover:border-cyan-300/50 hover:text-white"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-cyan-300" />
                    <span>Chat</span>
                    {unreadChatCount > 0 && !chatDrawerOpen && (
                      <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-slate-950 tabular-nums">
                        {unreadChatCount > 9 ? '9+' : unreadChatCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomPanelOpen(true)}
                    className="rounded-lg border border-emerald-400/35 bg-[#091d2b]/90 px-2.5 py-2 text-xs font-medium text-emerald-200 hover:text-white"
                  >
                    {room.code} ({room.members.length}/{room.maxMembers})
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Settings"
                className="rounded-lg border border-slate-400/20 bg-[#091226]/90 p-2 text-slate-200 hover:text-white"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleSound}
                aria-label="Toggle sound"
                className="rounded-lg border border-slate-400/20 bg-[#091226]/90 p-2 text-slate-200 hover:text-white"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => startLevel(activeLevel.id)}
                aria-label="Restart level"
                className="rounded-lg border border-slate-400/20 bg-[#091226]/90 p-2 text-slate-200 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label="Pause"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-[#091226]/90 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
            </div>
          </div>

          {/* In-Game Collapsible Chat Drawer */}
          {room && chatDrawerOpen && (
            <div className="pointer-events-auto fixed bottom-20 right-5 z-20 flex h-64 w-72 flex-col overflow-hidden rounded-xl border border-slate-400/25 bg-[#091226]/95">
              <div className="flex items-center justify-between border-b border-slate-400/15 px-3 py-2 text-xs font-medium text-cyan-200">
                <span className="truncate">
                  {room.name || 'Squad'} · {room.code}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => mpRef.current?.enableMic()}
                    aria-label="Toggle microphone inside chat"
                    className={`rounded-full p-1 transition-colors ${
                      micEnabled && !micMuted
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-slate-800 text-slate-200 hover:text-white'
                    }`}
                  >
                    {micEnabled && !micMuted ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatDrawerOpen(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    Hide
                  </button>
                </div>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
                {chat.map((msg) => {
                  const hero = getHeroById(msg.heroId);
                  const ts = new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-md px-2 py-1 ${
                        msg.system ? 'bg-slate-800/35 italic text-slate-400' : 'bg-[#0b152c] text-slate-100'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`font-semibold ${msg.system ? 'text-slate-400' : ''}`}
                          style={msg.system ? undefined : { color: hero.accent }}
                        >
                          {msg.system ? 'Room' : msg.senderName}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">{ts}</span>
                      </div>
                      <div className="break-words">{msg.text}</div>
                    </div>
                  );
                })}
              </div>
              {roomError && <p className="px-3 py-1 text-[11px] text-rose-300">{roomError}</p>}
              <form onSubmit={handleHudChatSubmit} className="flex gap-1.5 border-t border-slate-400/15 p-2">
                <input
                  type="text"
                  maxLength={240}
                  value={hudChatInput}
                  onChange={(e) => setHudChatInput(e.target.value)}
                  placeholder="Message squad..."
                  className="flex-1 rounded-md border border-slate-500/30 bg-[#050b18] px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  aria-label="Send"
                  className="rounded-md bg-cyan-400 px-2.5 py-1.5 text-slate-950 hover:bg-cyan-300"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* Brutal Dreadful Death / Team Wipe Full Restart Overlay */}
          {hud?.deathState && (
            <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#2a060b]/72 p-6">
              <div className="max-w-lg rounded-2xl border border-rose-500/60 bg-[#170408]/95 px-8 py-7 text-center shadow-[0_0_60px_rgba(225,29,72,0.45)]">
                <Skull className="mx-auto h-11 w-11 text-rose-500" />
                <p className="mt-2 text-xs font-semibold uppercase tracking-[0.22em] text-rose-300">
                  {hud.deathState.victimName} Perished
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-wide text-white sm:text-3xl">
                  {hud.deathState.cause}
                </h2>
                <p className="mt-3 text-xs text-rose-100/80">
                  Respawning Level {activeLevel.id} at Safe Start — completed tasks stay saved...
                </p>
              </div>
            </div>
          )}

          {/* Center Event Banner & Bottom Controls */}
          <div className="pointer-events-none fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2 text-center">
            {hud?.bannerText && !hud?.deathState && (
              <div className="rounded-xl border border-cyan-300/35 bg-[#09152e]/94 px-4 py-2 text-xs font-medium text-cyan-100">
                {hud.bannerText}
              </div>
            )}
            {hud?.promptText && !hud?.deathState && (
              <div className="rounded-lg border border-amber-300/45 bg-[#1b1620]/94 px-4 py-1.5 text-xs font-semibold text-amber-200">
                {hud.promptText}
              </div>
            )}
            {hud?.ability && !hud?.deathState && (
              <button
                type="button"
                onClick={() => bridgeRef.current?.triggerVirtualAction('ability')}
                disabled={!hud.ability.ready}
                className={`pointer-events-auto relative inline-flex items-center gap-2 overflow-hidden rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  hud.ability.ready
                    ? 'border-amber-300/70 bg-[#1a1509]/92 text-amber-200 hover:bg-amber-400/20'
                    : 'border-slate-500/35 bg-[#091226]/90 text-slate-400'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {hud.ability.name}{' '}
                  {hud.ability.ready ? '(Q)' : `· ${Math.ceil(hud.ability.cooldown)}s`}
                </span>
                {!hud.ability.ready && (
                  <span
                    className="absolute bottom-0 left-0 h-0.5 bg-amber-300/70 transition-all duration-150"
                    style={{
                      width: `${Math.max(0, 100 - (hud.ability.cooldown / hud.ability.maxCooldown) * 100)}%`,
                    }}
                  />
                )}
              </button>
            )}
            <div className="hidden rounded-lg bg-[#050b18]/85 px-3.5 py-1 text-xs text-slate-300/90 whitespace-nowrap lg:block">
              WASD/Arrows Move · Shift Run · Space Jump · Q Ability · Click or F Shoot · E Interact
            </div>
          </div>

          <TouchControls
            bridgeRef={bridgeRef}
            active={!paused && !roomPanelOpen && !chatDrawerOpen && !hud?.deathState}
          />

          {/* Pause Overlay */}
          {paused && (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040916]/75 p-6">
              <div className="w-full max-w-sm rounded-2xl border border-slate-400/20 bg-[#091226] p-6 text-center">
                <h2 className="font-display text-2xl font-medium text-white">Paused</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Level {activeLevel.id}: {activeLevel.name}
                </p>
                <div className="mt-5 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaused(false)}
                    className="rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => startLevel(activeLevel.id)}
                    className="rounded-xl border border-slate-400/25 py-2.5 text-sm text-slate-200 hover:bg-slate-800"
                  >
                    Restart Level
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaused(false);
                      setRoomPanelOpen(true);
                    }}
                    className="rounded-xl border border-cyan-400/30 py-2.5 text-sm text-cyan-200 hover:bg-cyan-950/60"
                  >
                    {room ? `Room ${room.code}` : 'Online Rooms'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="rounded-xl border border-slate-400/25 py-2.5 text-sm text-slate-200 hover:bg-slate-800"
                  >
                    Audio & Graphics Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaused(false);
                      setScreen('levels');
                    }}
                    className="rounded-xl border border-slate-400/25 py-2.5 text-sm text-slate-200 hover:bg-slate-800"
                  >
                    Level Select
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaused(false);
                      setScreen('menu');
                    }}
                    className="py-2 text-xs text-slate-400 hover:text-white"
                  >
                    Exit to Main Menu
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ======================== 6. LEVEL COMPLETE ======================== */}
      {screen === 'level-complete' && activeLevel && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040916]/75 p-6">
          <div className="w-full max-w-md rounded-2xl border border-cyan-400/35 bg-[#09152b] p-7 text-center">
            <p className="text-xs text-cyan-300">Level {activeLevel.id} Complete</p>
            <h2 className="mt-1 font-display text-2xl font-medium text-white">
              {activeLevel.name}
            </h2>
            <p className="mt-2 text-xs text-slate-300 tabular-nums">
              Campaign Progress: {save.campaign.completedLevels.length} / 20 ({campaignPct}%)
            </p>
            {lastRunStats && (
              <div className="mt-4 rounded-xl border border-cyan-400/20 bg-[#060d1e] px-4 py-3">
                <div className="flex items-center justify-center gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`h-6 w-6 ${
                        lastRunStats.stars >= n
                          ? 'fill-amber-300 text-amber-300'
                          : 'text-slate-600'
                      }`}
                    />
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-center gap-3 text-xs tabular-nums text-slate-200">
                  <span className="inline-flex items-center gap-1">
                    <Timer className="h-3.5 w-3.5 text-cyan-300" />
                    {formatRunTime(lastRunStats.elapsedMs)}
                    {lastRunStats.isNewBestTime && (
                      <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Best!
                      </span>
                    )}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className={lastRunStats.deaths === 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {lastRunStats.deaths === 0 ? 'No Deaths' : `${lastRunStats.deaths} Death${lastRunStats.deaths === 1 ? '' : 's'}`}
                  </span>
                </div>
              </div>
            )}
            <div className="mt-6 flex flex-col gap-2.5">
              {activeLevel.id < 20 && (
                <button
                  type="button"
                  onClick={() => startLevel(activeLevel.id + 1)}
                  className="rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300"
                >
                  Next Level ({activeLevel.id + 1})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLeaderboardLevelId(activeLevel.id);
                  setLeaderboardOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-950/25 py-2.5 text-sm font-medium text-amber-200 hover:border-amber-300 hover:text-white"
              >
                <Trophy className="h-4 w-4" />
                <span>View Leaderboard</span>
              </button>
              <button
                type="button"
                onClick={() => startLevel(activeLevel.id)}
                className="rounded-xl border border-slate-400/25 py-2.5 text-sm text-slate-200 hover:bg-slate-800"
              >
                Replay Level
              </button>
              <button
                type="button"
                onClick={() => setScreen('worlds')}
                className="py-2 text-xs text-slate-400 hover:text-white"
              >
                World Select
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== 7. WORLD COMPLETE ======================== */}
      {screen === 'world-complete' && activeLevel && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040916]/80 p-6">
          <div className="w-full max-w-md rounded-2xl border border-cyan-300/45 bg-[#0c1b36] p-7 text-center">
            <Gem className="mx-auto h-9 w-9 text-cyan-300" />
            <p className="mt-2 text-xs text-cyan-300">
              World {activeLevel.worldId} Cleared · Guardian Defeated
            </p>
            <h2 className="mt-1 font-display text-2xl font-medium text-white">
              {getWorldById(activeLevel.worldId).crystalName} Restored
            </h2>
            <p className="mt-2 text-xs text-slate-300">
              World {activeLevel.worldId + 1}: {getWorldById(activeLevel.worldId + 1).name} is now unlocked.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => startLevel(activeLevel.id + 1)}
                className="rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300"
              >
                Enter World {activeLevel.worldId + 1} (Level {activeLevel.id + 1})
              </button>
              <button
                type="button"
                onClick={() => setScreen('worlds')}
                className="rounded-xl border border-slate-400/25 py-2.5 text-sm text-slate-200 hover:bg-slate-800"
              >
                View All Worlds
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== 8. FINAL CAMPAIGN VICTORY ======================== */}
      {screen === 'campaign-victory' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040916]/82 p-6">
          <div className="w-full max-w-lg rounded-2xl border border-violet-300/50 bg-[#141132] p-8 text-center">
            <Crown className="mx-auto h-10 w-10 text-amber-300" />
            <p className="mt-2 text-xs text-violet-200">
              Campaign Complete · 20 / 20 Levels · 100%
            </p>
            <h2 className="mt-1 font-display text-3xl font-semibold text-white">
              Winter Kingdom Restored
            </h2>
            <p className="mt-3 text-sm text-slate-200/90 leading-relaxed">
              The Eternal Frost Spirit has yielded, and all four Winter Crystals now shine in harmony across Enchanted Meadow, Crystal Caverns, Ancient Ruins, and Mystic Forest.
            </p>
            <div className="mt-5 flex justify-center gap-4 text-xs text-cyan-200 tabular-nums">
              <span>4 / 4 Crystals</span>
              <span aria-hidden="true">·</span>
              <span>{save.collectibles.snowflakes.length} Snowflakes</span>
              <span aria-hidden="true">·</span>
              <span>{save.collectibles.stars.length} Stars</span>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setScreen('worlds')}
                className="rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300"
              >
                Replay Any World
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowcaseView('3d');
                  setShowcase({ kind: 'hero', id: save.player.selectedHero, anim: 'idle' });
                  setScreen('characters');
                }}
                className="rounded-xl border border-violet-300/40 px-5 py-2.5 text-sm text-violet-100 hover:bg-violet-500/20"
              >
                View Characters & Guardians
              </button>
              <button
                type="button"
                onClick={() => setScreen('menu')}
                className="px-4 py-2.5 text-xs text-slate-300 hover:text-white"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== ONLINE MULTIPLAYER ROOM MODAL ======================== */}
      <RoomPanel
        open={roomPanelOpen}
        onClose={() => setRoomPanelOpen(false)}
        connected={mpConnected}
        connectionStatus={mpStatus}
        room={room}
        selfId={selfId}
        playerName={playerName || 'Explorer'}
        selectedHero={save.player.selectedHero}
        onHeroChange={handleHeroChange}
        defaultLevelId={activeLevelId}
        error={roomError}
        passwordChallenge={passwordChallenge}
        onClearPasswordChallenge={() => setPasswordChallenge(null)}
        pendingAction={roomPending}
        onCreateRoom={(params) => {
          setRoomError(null);
          setPasswordChallenge(null);
          mpRef.current?.createRoom(params);
        }}
        onJoinRoom={(params) => {
          setRoomError(null);
          mpRef.current?.joinRoom({
            roomName: params.roomName,
            roomCode: params.roomCode,
            password: params.password,
            name: playerName.trim() || 'Explorer',
            heroId: save.player.selectedHero,
          });
        }}
        onLeaveRoom={() => mpRef.current?.leaveRoom()}
        onStartRoom={(levelId) => mpRef.current?.startRoom(levelId)}
        onSetRoomLevel={(levelId) => mpRef.current?.setRoomLevel(levelId)}
        chat={chat}
        onSendChat={(text) => {
          const sent = mpRef.current?.sendChat(text) ?? false;
          if (sent) setRoomError(null);
          return sent;
        }}
        micEnabled={micEnabled}
        micMuted={micMuted}
        localSpeaking={localSpeaking}
        micError={micError}
        onToggleMic={() => mpRef.current?.enableMic()}
        onDisableMic={() => mpRef.current?.disableMic()}
        onRetryConnection={() => mpRef.current?.retryNow()}
        initialJoinCode={inviteJoinCode}
        onKickMember={(memberId) => mpRef.current?.kickMember(memberId)}
        onOpenLeaderboard={(lvlId) => {
          setLeaderboardLevelId(lvlId);
          setLeaderboardOpen(true);
        }}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        musicVolume={save.player.musicVolume ?? 0.7}
        onMusicVolumeChange={(v) => {
          audioRef.current?.setMusicVolume(v);
          updateSave((prev) => ({
            ...prev,
            player: { ...prev.player, musicVolume: v },
          }));
        }}
        sfxVolume={save.player.sfxVolume ?? 0.9}
        onSfxVolumeChange={(v) => {
          audioRef.current?.setSfxVolume(v);
          updateSave((prev) => ({
            ...prev,
            player: { ...prev.player, sfxVolume: v },
          }));
        }}
        graphicsQuality={(save.player.graphicsQuality ?? 'high') as GraphicsQuality}
        onGraphicsQualityChange={(q) => {
          updateSave((prev) => ({
            ...prev,
            player: { ...prev.player, graphicsQuality: q },
          }));
        }}
        autoFollowCamera={save.player.autoFollowCamera ?? true}
        onToggleAutoFollowCamera={() => {
          updateSave((prev) => ({
            ...prev,
            player: {
              ...prev.player,
              autoFollowCamera: !(prev.player.autoFollowCamera ?? true),
            },
          }));
        }}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        initialLevelId={leaderboardLevelId}
        roomCode={room?.code ?? null}
        currentPlayerName={playerName}
      />

      {kickedNotice && !roomPanelOpen && (
        <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-rose-400/45 bg-[#1b0b12]/95 px-4 py-2.5 text-xs text-rose-100 shadow-xl">
          <span>{kickedNotice}</span>
          <button
            type="button"
            onClick={() => setKickedNotice(null)}
            className="rounded px-2 py-0.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/60"
          >
            Dismiss
          </button>
        </div>
      )}

      {!save.player.playerName && (
        <PlayerNameGate
          deviceId={deviceId}
          onClaimed={(lockedName) => {
            updateSave((prev) => ({
              ...prev,
              player: {
                ...prev.player,
                playerName: lockedName,
                deviceId,
              },
            }));
          }}
        />
      )}
    </main>
  );
}
