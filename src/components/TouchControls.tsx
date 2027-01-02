import { useEffect, useRef, useState } from 'react';
import { Crosshair, Hand, RotateCw, ArrowUp, Zap, Sparkles } from 'lucide-react';
import type { EngineExternalBridge } from './GameCanvas';

interface TouchControlsProps {
  bridgeRef: React.MutableRefObject<EngineExternalBridge | null>;
  active: boolean;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export function TouchControls({ bridgeRef, active }: TouchControlsProps) {
  const [isTouch, setIsTouch] = useState<boolean>(detectTouchDevice);
  const [isPortraitPhone, setIsPortraitPhone] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth && window.innerWidth <= 700 : false
  );
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintOn, setSprintOn] = useState(false);

  const stickRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const sprintRef = useRef(false);
  const lastVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const syncEnv = () => {
      setIsTouch(detectTouchDevice());
      setIsPortraitPhone(window.innerHeight > window.innerWidth && window.innerWidth <= 700);
    };
    window.addEventListener('resize', syncEnv);
    window.addEventListener('orientationchange', syncEnv);
    return () => {
      window.removeEventListener('resize', syncEnv);
      window.removeEventListener('orientationchange', syncEnv);
    };
  }, []);

  useEffect(() => {
    if (!active) {
      // The stick unmounts while inactive, so its pointerup never arrives.
      pointerIdRef.current = null;
      lastVecRef.current = { x: 0, y: 0 };
      setKnob({ x: 0, y: 0 });
      bridgeRef.current?.setVirtualInput(0, 0, false);
    }
  }, [active, bridgeRef]);

  if (!isTouch) return null;

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.max(24, rect.width * 0.36);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const nx = Math.abs(dx / maxR) < 0.08 ? 0 : dx / maxR;
    const ny = Math.abs(dy / maxR) < 0.08 ? 0 : dy / maxR;
    lastVecRef.current = { x: nx, y: ny };
    setKnob({ x: dx, y: dy });
    bridgeRef.current?.setVirtualInput(nx, ny, sprintRef.current);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    lastVecRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
    bridgeRef.current?.setVirtualInput(0, 0, sprintRef.current);
  };

  const toggleSprint = () => {
    const next = !sprintRef.current;
    sprintRef.current = next;
    setSprintOn(next);
    bridgeRef.current?.setVirtualInput(lastVecRef.current.x, lastVecRef.current.y, next);
  };

  if (!active) return null;

  return (
    <>
      {isPortraitPhone && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-cyan-300/40 bg-[#07142b]/95 px-3.5 py-1.5 text-[11px] font-medium text-cyan-100 shadow-lg">
          <RotateCw className="h-3.5 w-3.5 text-cyan-300" />
          Rotate to landscape for best gameplay
        </div>
      )}

      {/* Left Virtual Movement Joystick */}
      <div
        className="pointer-events-auto fixed z-20 flex items-end justify-start"
        style={{
          bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          left: 'max(0.9rem, env(safe-area-inset-left))',
          touchAction: 'none',
        }}
      >
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            if (pointerIdRef.current !== null) return;
            pointerIdRef.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            resetStick();
          }}
          onPointerCancel={(e) => {
            if (pointerIdRef.current !== e.pointerId) return;
            resetStick();
          }}
          className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-300/35 bg-[#061229]/60 shadow-lg sm:h-32 sm:w-32"
          style={{ touchAction: 'none' }}
          aria-label="Move Joystick"
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-cyan-300/15" />
          <div
            className="pointer-events-none h-12 w-12 rounded-full border-2 border-cyan-200/80 bg-cyan-400/35 shadow-inner sm:h-14 sm:w-14"
            style={{
              transform: `translate(${knob.x}px, ${knob.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right Touch Action Buttons */}
      <div
        className="pointer-events-auto fixed z-20 flex items-end gap-2.5"
        style={{
          bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
          right: 'max(0.9rem, env(safe-area-inset-right))',
          touchAction: 'none',
        }}
      >
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                bridgeRef.current?.triggerVirtualAction('ability');
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-amber-300/65 bg-amber-500/25 text-amber-100 shadow-lg active:scale-95 active:bg-amber-400/55"
              aria-label="Use Hero Ability"
            >
              <Sparkles className="h-4 w-4" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                toggleSprint();
              }}
              className={`flex h-11 w-11 items-center justify-center rounded-full border text-[10px] font-semibold transition-transform active:scale-95 ${
                sprintOn
                  ? 'border-amber-300 bg-amber-400/85 text-slate-950'
                  : 'border-slate-300/35 bg-[#061229]/70 text-slate-100'
              }`}
              aria-label="Toggle Sprint"
            >
              <Zap className="h-4 w-4" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                bridgeRef.current?.triggerVirtualAction('interact');
              }}
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-emerald-300/50 bg-emerald-500/25 text-emerald-100 active:scale-95 active:bg-emerald-400/50"
              aria-label="Interact"
            >
              <Hand className="h-5 w-5" />
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                bridgeRef.current?.triggerVirtualAction('shoot');
              }}
              className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-violet-300/60 bg-violet-500/30 text-violet-100 shadow-lg active:scale-95 active:bg-violet-400/60"
              aria-label="Shoot Frost Bolt"
            >
              <Crosshair className="h-6 w-6" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                bridgeRef.current?.triggerVirtualAction('jump');
              }}
              className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-cyan-300/75 bg-cyan-400/30 text-cyan-50 shadow-lg active:scale-95 active:bg-cyan-300/60"
              aria-label="Jump"
            >
              <ArrowUp className="h-7 w-7" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
