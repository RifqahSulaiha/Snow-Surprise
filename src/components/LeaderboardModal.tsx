import { useEffect, useState } from 'react';
import { Crown, RefreshCw, Star, Timer, Trophy, Users, X } from 'lucide-react';
import { CAMPAIGN_LEVELS } from '../game/campaign';
import { getHeroById } from '../game/characters';
import { LeaderboardEntry, fetchLeaderboard } from '../game/multiplayer';
import { formatRunTime } from '../game/save';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  initialLevelId: number;
  roomCode?: string | null;
  currentPlayerName?: string;
}

export function LeaderboardModal({
  open,
  onClose,
  initialLevelId,
  roomCode,
  currentPlayerName,
}: LeaderboardModalProps) {
  const [levelId, setLevelId] = useState(initialLevelId);
  const [scope, setScope] = useState<'global' | 'room'>(roomCode ? 'room' : 'global');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLevelId(initialLevelId);
    setScope(roomCode ? 'room' : 'global');
  }, [open, initialLevelId, roomCode]);

  const load = async (targetLevel: number, targetScope: 'global' | 'room') => {
    setLoading(true);
    setError(null);
    const res = await fetchLeaderboard({
      levelId: targetLevel,
      scope: targetScope,
      roomCode: targetScope === 'room' ? roomCode || '' : '',
    });
    setEntries(res.entries);
    setError(res.error);
    setLoading(false);
  };

  useEffect(() => {
    if (!open) return;
    load(levelId, scope);
  }, [open, levelId, scope, roomCode]);

  if (!open) return null;

  const selectedLevel = CAMPAIGN_LEVELS.find((l) => l.id === levelId) ?? CAMPAIGN_LEVELS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040916]/80 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#091226] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-400/15 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-display text-base font-medium text-white">Speedrun Leaderboards</h2>
              <p className="text-[11px] text-slate-400">
                Lv {selectedLevel.id}: {selectedLevel.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="rounded-lg border border-slate-400/20 p-1.5 text-slate-300 hover:border-amber-300/50 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-400/15 bg-[#060d1e] px-5 py-3">
          <div className="inline-flex rounded-lg border border-slate-400/20 bg-[#0b152c] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScope('global')}
              className={`rounded-md px-3 py-1 font-medium transition-colors ${
                scope === 'global'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Global
            </button>
            <button
              type="button"
              disabled={!roomCode}
              onClick={() => setScope('room')}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                scope === 'room'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="h-3 w-3" />
              Room
            </button>
          </div>

          <select
            value={levelId}
            onChange={(e) => setLevelId(Number(e.target.value))}
            aria-label="Select leaderboard level"
            className="min-w-[150px] flex-1 rounded-lg border border-slate-400/25 bg-[#0b152c] px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-300"
          >
            {CAMPAIGN_LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                Lv {l.id}: {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => load(levelId, scope)}
            aria-label="Refresh leaderboard"
            className="rounded-lg border border-slate-400/20 bg-[#0b152c] p-1.5 text-slate-300 hover:border-cyan-300/40 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Entries */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {error ? (
            <p className="rounded-xl border border-rose-400/30 bg-rose-950/30 px-4 py-3 text-center text-xs text-rose-200">
              {error}
            </p>
          ) : loading && entries.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">Loading fastest runs...</p>
          ) : entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-600/60 py-10 text-center">
              <Timer className="mx-auto h-6 w-6 text-slate-500" />
              <p className="mt-2 text-xs text-slate-300">
                No {scope === 'room' ? 'room' : 'global'} runs recorded for Level {levelId} yet.
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Clear the level to claim #1!
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {entries.map((entry, idx) => {
                const rank = idx + 1;
                const hero = getHeroById(entry.heroId);
                const isMe =
                  Boolean(currentPlayerName) &&
                  entry.playerName.toLowerCase() === currentPlayerName?.toLowerCase();
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                      isMe
                        ? 'border-cyan-400/60 bg-cyan-950/35'
                        : rank === 1
                          ? 'border-amber-400/45 bg-amber-950/20'
                          : 'border-slate-500/20 bg-[#060d1e]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                          rank === 1
                            ? 'bg-amber-400 text-slate-950'
                            : rank === 2
                              ? 'bg-slate-200 text-slate-950'
                              : rank === 3
                                ? 'bg-amber-700 text-amber-50'
                                : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {rank === 1 ? <Crown className="h-3.5 w-3.5" /> : rank}
                      </span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: hero.accent }}
                        title={hero.name}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 truncate font-semibold text-white">
                          <span className="truncate">{entry.playerName}</span>
                          {entry.mode === 'coop' && (
                            <span className="shrink-0 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-cyan-200">
                              Co-op
                            </span>
                          )}
                        </div>
                        {entry.members.length > 1 && (
                          <div className="truncate text-[10px] text-slate-400">
                            Team: {entry.members.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3 tabular-nums">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`h-3 w-3 ${
                              entry.stars >= n
                                ? 'fill-amber-300 text-amber-300'
                                : 'text-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="hidden text-[10px] text-slate-400 sm:inline">
                        {entry.deaths === 0 ? '0 deaths' : `${entry.deaths}d`}
                      </span>
                      <span className="min-w-[44px] text-right font-mono text-xs font-semibold text-cyan-200">
                        {formatRunTime(entry.elapsedMs)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
