import { AnimatePresence, motion } from 'framer-motion';
import { Bot, WifiOff } from 'lucide-react';
import React from 'react';
import type { SanitizedSeat } from '../../engine/types';
import type { ActiveEmote } from '../../hooks/useGameController';
import { AvatarIcon } from '../../utils/avatars';
import { CardBack } from '../cards/CardBack';
import { TurnRing } from './TurnRing';

interface OpponentSeatProps {
  seat: SanitizedSeat;
  position: 'left' | 'top' | 'right';
  isTurn: boolean;
  turnSeq: number;
  turnDurationMs: number;
  turnRemainingMs: number;
  emote?: ActiveEmote;
}

export function OpponentSeat({
  seat,
  position,
  isTurn,
  turnSeq,
  turnDurationMs,
  turnRemainingMs,
  emote,
}: OpponentSeatProps): React.ReactElement {
  if (seat.slotType === 'OPEN') {
    return (
      <div className="hud-panel flex items-center gap-2 rounded-2xl border-dashed border-white/15 px-3 py-2 opacity-55">
        <div className="h-8 w-8 rounded-full border border-dashed border-white/25 bg-white/5" />
        <span className="text-[11px] font-medium text-emerald-100/60">
          Chỗ trống
        </span>
      </div>
    );
  }

  const isLowCards = seat.cardCount > 0 && seat.cardCount <= 3;
  const isFinished = seat.finishRank !== null;
  const isCompactSide = position === 'left' || position === 'right';

  const emoteBubblePos =
    position === 'top'
      ? 'top-full mt-2 left-1/2 -translate-x-1/2'
      : position === 'left'
        ? 'left-full ml-2 top-1/2 -translate-y-1/2'
        : 'right-full mr-2 top-1/2 -translate-y-1/2';

  return (
    <div className="relative flex flex-col items-center">
      <div
        className={`hud-panel flex items-center gap-2 sm:gap-2.5 rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 transition-all ${
          isTurn
            ? 'ring-2 ring-amber-400/80 bg-[#0d3326]/90 shadow-[0_0_24px_rgba(245,208,97,0.25)]'
            : seat.hasPassed
              ? 'opacity-65'
              : ''
        } ${isCompactSide ? 'flex-col sm:flex-row text-center sm:text-left' : 'flex-row'}`}
      >
        <TurnRing
          active={isTurn}
          turnSeq={turnSeq}
          durationMs={turnDurationMs}
          initialRemainingMs={turnRemainingMs}
          size={46}
        >
          <AvatarIcon id={seat.avatar} size={38} />
        </TurnRing>

        <div className="min-w-0 max-w-[90px] sm:max-w-[125px]">
          <div className="flex items-center justify-center sm:justify-start gap-1">
            <span className="truncate text-xs font-bold text-white sm:text-sm">
              {seat.nickname}
            </span>
            {seat.slotType === 'BOT' && (
              <Bot className="h-3 w-3 shrink-0 text-emerald-300" />
            )}
            {seat.slotType === 'HUMAN' && !seat.isOnline && (
              <WifiOff className="h-3 w-3 shrink-0 text-red-400" />
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center justify-center sm:justify-start gap-1">
            <span className="font-mono-code text-[10px] font-semibold text-amber-200/85">
              {seat.score >= 0 ? `+${seat.score}` : seat.score}đ
            </span>

            {seat.isConged ? (
              <span className="rounded bg-red-500/25 px-1.5 py-0.2 text-[10px] font-extrabold text-red-200">
                Cóng!
              </span>
            ) : isFinished ? (
              <span className="rounded bg-amber-400/25 px-1.5 py-0.2 text-[10px] font-extrabold text-amber-200">
                {seat.lastAction}
              </span>
            ) : seat.hasPassed ? (
              <span className="rounded bg-white/10 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-100/70">
                Bỏ lượt
              </span>
            ) : seat.lastAction ? (
              <span className="truncate max-w-[78px] rounded bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-200">
                {seat.lastAction}
              </span>
            ) : null}
          </div>
        </div>

        {/* Remaining Card Mini Stack */}
        {!isFinished && !seat.isConged && (
          <div className="relative flex items-center pl-1">
            <div className="relative h-9 w-6 sm:h-10 sm:w-7">
              <CardBack className="absolute inset-0 h-full w-full" />
              <div
                className={`font-mono-code absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-extrabold shadow ${
                  isLowCards
                    ? 'animate-pulse bg-red-500 text-white ring-2 ring-red-300'
                    : 'bg-amber-400 text-amber-950'
                }`}
              >
                {seat.cardCount}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Emote Bubble */}
      <AnimatePresence>
        {emote && (
          <motion.div
            key={emote.id}
            initial={{ opacity: 0, scale: 0.4, y: 10 }}
            animate={{ opacity: 1, scale: 1.1, y: 0 }}
            exit={{ opacity: 0, scale: 0.7, y: -12 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20 }}
            className={`pointer-events-none absolute z-30 flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-300/40 bg-[#082219]/95 text-2xl shadow-xl ${emoteBubblePos}`}
          >
            {emote.emote}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
