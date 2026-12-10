import { AnimatePresence, motion } from 'framer-motion';
import React from 'react';
import { getComboDisplayName } from '../../engine/combinations';
import type {
  EvaluatedCombo,
  SanitizedSeat,
  SeatIndex,
  TablePlayEntry,
} from '../../engine/types';
import { PlayingCard } from '../cards/PlayingCard';

interface PlayPileProps {
  tableCombo: EvaluatedCombo | null;
  tablePlayHistory: TablePlayEntry[];
  seats: SanitizedSeat[];
  lastPlayedBy: SeatIndex | null;
  mustIncludeCardId: string | null;
  isMyTurn: boolean;
  mySeat: SeatIndex;
  isDealing?: boolean;
  impactBurstKey?: number;
}

const SPARKS = Array.from({ length: 16 }).map((_, idx) => {
  const angle = (idx / 16) * Math.PI * 2;
  const dist = idx % 2 === 0 ? 112 : 76;
  return {
    id: idx,
    x: Math.round(Math.cos(angle) * dist),
    y: Math.round(Math.sin(angle) * dist),
    size: idx % 3 === 0 ? 9 : 6,
  };
});

function seededRotation(seedStr: string, index: number): number {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  return ((Math.abs(hash + index * 17) % 11) - 5) * 1.1;
}

function getSeatOriginVector(
  actorSeat: SeatIndex,
  mySeat: SeatIndex,
): { x: number; y: number; rotOffset: number } {
  const rel = (actorSeat - mySeat + 4) % 4;
  switch (rel) {
    case 0: // Bottom (Local Player)
      return { x: 0, y: 185, rotOffset: 0 };
    case 1: // Right Opponent
      return { x: 230, y: 12, rotOffset: 14 };
    case 2: // Top Opponent
      return { x: 0, y: -170, rotOffset: -8 };
    case 3: // Left Opponent
    default:
      return { x: -230, y: 12, rotOffset: -14 };
  }
}

export function PlayPile({
  tableCombo,
  tablePlayHistory,
  seats,
  lastPlayedBy,
  mustIncludeCardId,
  isMyTurn,
  mySeat,
  isDealing = false,
  impactBurstKey = 0,
}: PlayPileProps): React.ReactElement {
  const prevPlay =
    tablePlayHistory.length >= 2
      ? tablePlayHistory[tablePlayHistory.length - 2]
      : null;
  const latestPlay =
    tablePlayHistory.length >= 1
      ? tablePlayHistory[tablePlayHistory.length - 1]
      : null;

  const activeOwner =
    lastPlayedBy !== null ? seats[lastPlayedBy]?.nickname : null;

  return (
    <div className="relative flex min-h-[135px] sm:min-h-[168px] w-full max-w-xl flex-col items-center justify-center px-2">
      {/* Subtle Felt Center Medallion Ring */}
      <div
        className="pointer-events-none absolute h-36 w-64 sm:h-44 sm:w-80 rounded-full border border-amber-300/10 bg-black/20"
        aria-hidden="true"
      />

      {/* Golden Particle Burst VFX on Chop / Tứ Quý / Tới Trắng */}
      <AnimatePresence>
        {impactBurstKey > 0 && (
          <motion.div
            key={`burst-${impactBurstKey}`}
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.56, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
            aria-hidden="true"
          >
            {/* Expanding Gold Shockwave Ring */}
            <motion.div
              initial={{ scale: 0.3, opacity: 0.9 }}
              animate={{ scale: 1.75, opacity: 0 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              className="absolute h-28 w-28 rounded-full border-2 border-amber-300 shadow-[0_0_28px_rgba(245,208,97,0.85)]"
            />
            {/* Radial Golden Sparks */}
            {SPARKS.map((sp) => (
              <motion.span
                key={sp.id}
                initial={{ x: 0, y: 0, scale: 0.5, opacity: 1 }}
                animate={{ x: sp.x, y: sp.y, scale: 1.15, opacity: 0 }}
                transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                style={{ width: sp.size, height: sp.size }}
                className="absolute rounded-full bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-500 shadow-[0_0_12px_rgba(245,208,97,0.95)]"
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {isDealing ? null : tableCombo === null || !latestPlay ? (
        <div className="relative z-10 flex flex-col items-center gap-1.5 text-center">
          <div className="rounded-full border border-amber-300/25 bg-black/30 px-4 py-1.5 text-xs font-semibold text-amber-200/90 sm:text-sm">
            {mustIncludeCardId && isMyTurn
              ? 'Lượt mở màn · Hãy đánh kèm quân 3♠'
              : isMyTurn
                ? 'Lượt bạn đi đầu · Chọn bài để đánh'
                : 'Đang mở vòng mới...'}
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex flex-col items-center">
          <div className="relative flex items-center justify-center min-h-[96px] sm:min-h-[116px]">
            {/* Previous play in the same trick dimmed underneath */}
            {prevPlay && !latestPlay.isNewTrick && (
              <div
                className="pointer-events-none absolute -translate-y-3 -translate-x-4 flex items-center opacity-35 scale-90"
                aria-hidden="true"
              >
                {prevPlay.combo.cards.map((card, idx) => (
                  <div
                    key={`prev-${prevPlay.id}-${card.id}`}
                    style={{
                      marginLeft: idx === 0 ? 0 : -26,
                      transform: `rotate(${seededRotation(prevPlay.id, idx) - 4}deg)`,
                    }}
                  >
                    <PlayingCard card={card} size="sm" dimmed />
                  </div>
                ))}
              </div>
            )}

            {/* Latest Active Play with Directional Trajectory */}
            <AnimatePresence mode="popLayout">
              <motion.div
                key={latestPlay.id}
                exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.16 } }}
                className="relative flex items-center justify-center"
              >
                {latestPlay.combo.cards.map((card, idx) => {
                  const rot = seededRotation(latestPlay.id, idx);
                  const origin = getSeatOriginVector(latestPlay.seatIndex, mySeat);
                  const overlap =
                    latestPlay.combo.cards.length > 6
                      ? -30
                      : latestPlay.combo.cards.length > 4
                        ? -24
                        : -18;
                  return (
                    <motion.div
                      key={`${latestPlay.id}-${card.id}`}
                      initial={{
                        opacity: 0,
                        x: origin.x,
                        y: origin.y,
                        scale: 1.12,
                        rotate: rot + origin.rotOffset,
                      }}
                      animate={{
                        opacity: 1,
                        x: 0,
                        y: 0,
                        scale: 1,
                        rotate: rot,
                      }}
                      transition={{
                        duration: 0.36,
                        delay: idx * 0.045,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      style={{
                        marginLeft: idx === 0 ? 0 : overlap,
                      }}
                    >
                      <PlayingCard card={card} size="md" />
                    </motion.div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Combo Context Pill */}
          <motion.div
            key={`label-${latestPlay.id}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.08 }}
            className="mt-2.5 flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3.5 py-1 text-[11px] font-semibold text-emerald-50 shadow-sm sm:text-xs"
          >
            <span className="text-amber-300 font-bold">
              {getComboDisplayName(latestPlay.combo)}
            </span>
            {activeOwner && (
              <>
                <span className="text-white/30">·</span>
                <span className="text-emerald-100/80">{activeOwner}</span>
              </>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
}
