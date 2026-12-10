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
}

function seededRotation(seedStr: string, index: number): number {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const normalized = ((Math.abs(hash + index * 17) % 11) - 5) * 1.1;
  return normalized;
}

export function PlayPile({
  tableCombo,
  tablePlayHistory,
  seats,
  lastPlayedBy,
  mustIncludeCardId,
  isMyTurn,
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
        className="pointer-events-none absolute h-36 w-64 sm:h-44 sm:w-80 rounded-full border border-amber-300/10 bg-emerald-950/20"
        aria-hidden="true"
      />

      {tableCombo === null || !latestPlay ? (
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
            {/* Previous trick dimmed underneath */}
            {prevPlay && (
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

            {/* Latest Active Play */}
            <AnimatePresence mode="popLayout">
              <motion.div
                key={latestPlay.id}
                initial={{ opacity: 0, scale: 1.24, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                className="relative flex items-center justify-center"
              >
                {latestPlay.combo.cards.map((card, idx) => {
                  const rot = seededRotation(latestPlay.id, idx);
                  const overlap =
                    latestPlay.combo.cards.length > 6
                      ? -30
                      : latestPlay.combo.cards.length > 4
                        ? -24
                        : -18;
                  return (
                    <div
                      key={card.id}
                      style={{
                        marginLeft: idx === 0 ? 0 : overlap,
                        transform: `rotate(${rot}deg)`,
                      }}
                    >
                      <PlayingCard card={card} size="md" />
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Combo Context Pill */}
          <div className="mt-2.5 flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3.5 py-1 text-[11px] font-semibold text-emerald-50 shadow-sm sm:text-xs">
            <span className="text-amber-300 font-bold">
              {getComboDisplayName(latestPlay.combo)}
            </span>
            {activeOwner && (
              <>
                <span className="text-white/30">·</span>
                <span className="text-emerald-100/80">{activeOwner}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
