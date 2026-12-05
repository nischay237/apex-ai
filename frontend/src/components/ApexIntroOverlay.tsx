import React, { useEffect, useState } from 'react';

const WORDS = ['APEX', 'AI'];

export function ApexIntroOverlay() {
  const [phase, setPhase] = useState<'enter' | 'exit' | 'done'>(() =>
    (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test' ? 'done' : 'enter'
  );

  useEffect(() => {
    if (phase === 'done') return;
    const exitTimer = window.setTimeout(() => setPhase('exit'), 2500);
    const doneTimer = window.setTimeout(() => setPhase('done'), 3300);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      onClick={() => setPhase('exit')}
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-[#0B0B0D] text-white cursor-pointer select-none transition-opacity duration-[800ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        phase === 'exit' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative flex flex-col items-center gap-5 px-6 text-center">
        <div className="flex items-center gap-4 sm:gap-6 py-1">
          {WORDS.map((word, idx) => (
            <span
              key={word}
              style={{
                fontFamily: "'Instrument Serif', Georgia, serif",
                animationDelay: `${idx * 340}ms`,
              }}
              className="inline-block text-5xl sm:text-7xl font-normal text-stone-100 opacity-0 animate-apex-curtain"
            >
              {word}
            </span>
          ))}
        </div>

        <div className="h-[1px] w-44 sm:w-64 overflow-hidden bg-white/15">
          <div
            className="h-full w-full origin-center animate-apex-rule"
            style={{
              background: 'linear-gradient(90deg, transparent, #E7E5E4, transparent)',
            }}
          />
        </div>

        <p
          className="text-[11px] uppercase tracking-[0.32em] text-stone-400 animate-apex-sub"
          style={{ fontFamily: "'Geist Mono', monospace" }}
        >
          Autonomous Engineering Intelligence
        </p>
      </div>
    </div>
  );
}
