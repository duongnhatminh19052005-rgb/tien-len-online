import React, { useEffect, useState } from 'react';

interface TurnRingProps {
  active: boolean;
  turnSeq: number;
  durationMs: number;
  initialRemainingMs: number;
  size: number;
  strokeWidth?: number;
  children: React.ReactNode;
}

export function TurnRing({
  active,
  turnSeq,
  durationMs,
  initialRemainingMs,
  size,
  strokeWidth = 3.5,
  children,
}: TurnRingProps): React.ReactElement {
  const clampedInitial = Math.min(durationMs, Math.max(0, initialRemainingMs));
  const [timerState, setTimerState] = useState<{
    turnSeq: number;
    remainingMs: number;
  }>({
    turnSeq,
    remainingMs: clampedInitial,
  });

  useEffect(() => {
    if (!active) return;

    const startedAt = performance.now();
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      setTimerState({
        turnSeq,
        remainingMs: Math.max(0, clampedInitial - elapsed),
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [active, turnSeq, clampedInitial]);

  const remainingMs = !active
    ? 0
    : timerState.turnSeq === turnSeq
      ? timerState.remainingMs
      : clampedInitial;

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio =
    active && durationMs > 0
      ? Math.max(0, Math.min(1, remainingMs / durationMs))
      : 0;
  const dashOffset = circumference * (1 - ratio);
  const isUrgent = active && remainingMs <= 5000;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      {active && (
        <svg
          width={size}
          height={size}
          className="pointer-events-none absolute inset-0 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={isUrgent ? '#f87171' : '#f5d061'}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-100 ease-linear"
          />
        </svg>
      )}
      {children}
      {active && (
        <span
          className={`font-mono-code absolute -bottom-1.5 rounded-full px-1.5 py-0.2 text-[9px] font-bold shadow ${
            isUrgent ? 'bg-red-500 text-white' : 'bg-amber-400 text-amber-950'
          }`}
        >
          {Math.ceil(remainingMs / 1000)}s
        </span>
      )}
    </div>
  );
}
