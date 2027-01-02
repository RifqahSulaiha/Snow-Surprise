import { Volume2, VolumeX, Sliders, X, Monitor, Keyboard, Video } from 'lucide-react';
import type { GraphicsQuality } from '../game/save';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  musicVolume: number;
  onMusicVolumeChange: (v: number) => void;
  sfxVolume: number;
  onSfxVolumeChange: (v: number) => void;
  graphicsQuality: GraphicsQuality;
  onGraphicsQualityChange: (q: GraphicsQuality) => void;
  autoFollowCamera: boolean;
  onToggleAutoFollowCamera: () => void;
}

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string; hint: string }> = [
  { id: 'low', label: 'Low', hint: 'Best FPS · No shadows' },
  { id: 'medium', label: 'Medium', hint: 'Balanced visuals' },
  { id: 'high', label: 'High', hint: 'Full aurora & sharp DPR' },
];

export function SettingsDrawer({
  open,
  onClose,
  soundEnabled,
  onToggleSound,
  musicVolume,
  onMusicVolumeChange,
  sfxVolume,
  onSfxVolumeChange,
  graphicsQuality,
  onGraphicsQualityChange,
  autoFollowCamera,
  onToggleAutoFollowCamera,
}: SettingsDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-[#040916]/65 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col overflow-hidden border-l border-slate-400/25 bg-[#091226] text-slate-100 shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl sm:border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-400/15 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-4 w-4 text-cyan-300" />
            <h2 className="font-display text-base font-medium text-white">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg border border-slate-400/20 p-1.5 text-slate-300 hover:border-cyan-300/40 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Audio Section */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-200">
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>Audio</span>
              </div>
              <button
                type="button"
                onClick={onToggleSound}
                className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                  soundEnabled
                    ? 'border-cyan-400/60 bg-cyan-400/20 text-cyan-100'
                    : 'border-slate-500/40 bg-slate-800/80 text-slate-300'
                }`}
              >
                {soundEnabled ? 'Master On' : 'Master Off'}
              </button>
            </div>

            <label className="block space-y-1.5 text-xs text-slate-300">
              <div className="flex justify-between tabular-nums">
                <span>Music & Wind</span>
                <span className="text-cyan-200">{Math.round(musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(musicVolume * 100)}
                onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer accent-cyan-400"
              />
            </label>

            <label className="block space-y-1.5 text-xs text-slate-300">
              <div className="flex justify-between tabular-nums">
                <span>Sound Effects</span>
                <span className="text-cyan-200">{Math.round(sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(sfxVolume * 100)}
                onChange={(e) => onSfxVolumeChange(Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer accent-cyan-400"
              />
            </label>
          </section>

          {/* Graphics Quality */}
          <section className="space-y-3 border-t border-slate-400/15 pt-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-200">
              <Monitor className="h-3.5 w-3.5" />
              <span>Graphics Quality</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((opt) => {
                const active = graphicsQuality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onGraphicsQualityChange(opt.id)}
                    className={`rounded-xl border px-2.5 py-2.5 text-center transition-colors ${
                      active
                        ? 'border-cyan-400 bg-cyan-400/20 text-white'
                        : 'border-slate-500/25 bg-[#060d1e] text-slate-300 hover:border-slate-400/50 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="mt-0.5 text-[10px] leading-tight text-slate-400">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Camera Follow */}
          <section className="space-y-2.5 border-t border-slate-400/15 pt-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-200">
                <Video className="h-3.5 w-3.5" />
                <span>Smart Follow Camera</span>
              </div>
              <button
                type="button"
                onClick={onToggleAutoFollowCamera}
                className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                  autoFollowCamera
                    ? 'border-cyan-400/60 bg-cyan-400/20 text-cyan-100'
                    : 'border-slate-500/40 bg-slate-800/80 text-slate-300'
                }`}
              >
                {autoFollowCamera ? 'On' : 'Manual'}
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Gently rotates behind your hero as you run. Drag anytime to look around freely.
            </p>
          </section>

          {/* Controls Legend */}
          <section className="space-y-2.5 border-t border-slate-400/15 pt-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Keyboard className="h-3.5 w-3.5" />
              <span>Controls</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
              <div className="rounded-lg bg-[#060d1e] px-2.5 py-1.5">
                <span className="font-semibold text-cyan-300">WASD / Arrows</span> Move
              </div>
              <div className="rounded-lg bg-[#060d1e] px-2.5 py-1.5">
                <span className="font-semibold text-cyan-300">Shift</span> Sprint
              </div>
              <div className="rounded-lg bg-[#060d1e] px-2.5 py-1.5">
                <span className="font-semibold text-cyan-300">Space</span> Double Jump
              </div>
              <div className="rounded-lg bg-[#060d1e] px-2.5 py-1.5">
                <span className="font-semibold text-cyan-300">Click / F</span> Shoot Bolt
              </div>
              <div className="rounded-lg bg-[#060d1e] px-2.5 py-1.5">
                <span className="font-semibold text-amber-300">Q</span> Hero Ability
              </div>
              <div className="rounded-lg bg-[#060d1e] px-2.5 py-1.5">
                <span className="font-semibold text-emerald-300">E</span> Interact
              </div>
            </div>
          </section>
        </div>

        <div className="border-t border-slate-400/15 p-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-cyan-400 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
