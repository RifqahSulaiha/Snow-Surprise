import { useState } from 'react';
import { Lock, Snowflake } from 'lucide-react';
import { getApiBaseUrl } from '../game/multiplayer';

interface PlayerNameGateProps {
  deviceId: string;
  onClaimed: (lockedName: string) => void;
}

function cleanNameInput(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/[^a-zA-Z0-9 _'-]/g, '')
    .slice(0, 20);
}

export function PlayerNameGate({ deviceId, onClaimed }: PlayerNameGateProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const postClaim = async (url: string, cleaned: string) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        action: 'claimName',
        name: cleaned,
        deviceId,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      name?: string;
      error?: string;
    };
    return { res, data };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanNameInput(name).replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) {
      setError('Please enter a name between 2 and 20 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const apiBase = getApiBaseUrl();
      let { res, data } = await postClaim(`${apiBase}/api/rooms`, cleaned);

      // If a separate VITE_API_URL points at an older deployment without claimName, try same-origin.
      const isMissingClaimRoute =
        res.status === 404 ||
        res.status === 405 ||
        (res.status === 401 && /unauthorized room session/i.test(data.error || ''));
      if (apiBase && isMissingClaimRoute) {
        ({ res, data } = await postClaim('/api/rooms', cleaned));
      }

      if (!res.ok) {
        const stillMissing =
          res.status === 401 && /unauthorized room session/i.test(data.error || '');
        setError(
          stillMissing
            ? 'The game server is still updating name registration. Please refresh the page and try again.'
            : data.error || 'That name could not be claimed. Please try another.'
        );
        setSubmitting(false);
        return;
      }

      const finalName =
        typeof data.name === 'string' && data.name.trim().length >= 2
          ? data.name.trim()
          : cleaned;
      onClaimed(finalName);
    } catch {
      setError('Unable to check name availability right now. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-name-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040916]/82 p-4 backdrop-blur-md"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-cyan-300/30 bg-[#091226]/96 p-6 shadow-2xl sm:p-7"
      >
        <div className="mb-4 flex items-center gap-2.5 text-cyan-300">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-300/30 bg-cyan-400/15">
            <Snowflake className="h-5 w-5" />
          </span>
          <div>
            <h1
              id="player-name-gate-title"
              className="font-display text-xl font-semibold text-white"
            >
              Pepelo-Snowy Adventure
            </h1>
            <p className="text-xs text-cyan-100/75">Choose your unique player name</p>
          </div>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-slate-300/90">
          Your name identifies you in solo play, rooms, and chat. Once saved, it stays permanently locked to your game.
        </p>

        <label className="block text-xs font-medium text-slate-200">
          Player Name
          <input
            type="text"
            autoFocus
            maxLength={20}
            value={name}
            disabled={submitting}
            onChange={(e) => {
              setName(cleanNameInput(e.target.value));
              if (error) setError(null);
            }}
            placeholder="e.g. FrostNova"
            autoComplete="nickname"
            className="mt-1.5 w-full rounded-xl border border-slate-400/30 bg-[#060d1e] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-cyan-400 disabled:opacity-60"
          />
        </label>

        {error && (
          <p className="mt-2.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
          <Lock className="h-3.5 w-3.5 shrink-0 text-cyan-300/80" />
          <span>2–20 letters or numbers · Cannot be changed later</span>
        </div>

        <button
          type="submit"
          disabled={submitting || name.trim().length < 2}
          className="mt-5 w-full rounded-xl bg-cyan-400 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {submitting ? 'Checking availability...' : 'Lock Name & Enter Game'}
        </button>
      </form>
    </div>
  );
}
