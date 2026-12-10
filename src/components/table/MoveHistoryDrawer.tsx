import { AnimatePresence, motion } from 'framer-motion';
import { History, Swords, X } from 'lucide-react';
import React from 'react';
import { getComboDisplayName } from '../../engine/combinations';
import { isRedSuit, rankLabel, suitSymbol } from '../../engine/deck';
import type { Card, SanitizedSeat, TablePlayEntry } from '../../engine/types';
import { AvatarIcon } from '../../utils/avatars';

const ALL_TWOS: Array<{ id: string; rank: 15; suit: 0 | 1 | 2 | 3 }> = [
  { id: '15-0', rank: 15, suit: 0 },
  { id: '15-1', rank: 15, suit: 1 },
  { id: '15-2', rank: 15, suit: 2 },
  { id: '15-3', rank: 15, suit: 3 },
];

interface MoveHistoryDrawerProps {
  open: boolean;
  history: TablePlayEntry[];
  playedTwos: Card[];
  seats: SanitizedSeat[];
  onClose: () => void;
}

export function MoveHistoryDrawer({
  open,
  history,
  playedTwos,
  seats,
  onClose,
}: MoveHistoryDrawerProps): React.ReactElement {
  const spentIds = new Set(playedTwos.map((c) => c.id));
  const reversed = [...history].reverse();

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, x: 24, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 24, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="hud-panel fixed right-2 top-14 z-40 flex max-h-[72dvh] w-[min(340px,calc(100vw-16px))] flex-col overflow-hidden rounded-2xl border border-white/15 shadow-2xl sm:right-5 sm:top-16"
          aria-label="Lịch sử đánh"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-amber-300" />
              <h3 className="text-xs font-extrabold tracking-wide text-white uppercase sm:text-sm">
                Lịch sử đánh ({history.length}/8)
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-emerald-100/70 transition hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Đóng lịch sử đánh"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Spent 2s (Heo) Tracker */}
          <div className="border-b border-white/10 bg-black/25 px-4 py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-emerald-100/75">
              <span>Heo (2) đã ra</span>
              <span className="font-mono-code text-amber-300">
                {spentIds.size}/4
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {ALL_TWOS.map((two) => {
                const spent = spentIds.has(two.id);
                const red = isRedSuit(two.suit);
                return (
                  <div
                    key={two.id}
                    className={`flex items-center justify-center gap-0.5 rounded-lg border py-1 text-xs font-extrabold transition ${
                      spent
                        ? 'border-amber-400/50 bg-amber-400/20 text-amber-200 line-through opacity-90'
                        : 'border-white/10 bg-white/5 text-white/45'
                    }`}
                    title={spent ? 'Đã đánh' : 'Chưa ra'}
                  >
                    <span>2</span>
                    <span className={spent && red ? 'text-rose-300' : ''}>
                      {suitSymbol(two.suit)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Last 8 Combos */}
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {reversed.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-100/60">
                Chưa có nước đi nào trong ván này.
              </div>
            ) : (
              reversed.map((entry, idx) => {
                const actor = seats[entry.seatIndex];
                const victim =
                  entry.victimSeat !== undefined
                    ? seats[entry.victimSeat]
                    : null;
                return (
                  <div
                    key={entry.id}
                    className={`rounded-xl border p-2.5 text-left ${
                      idx === 0
                        ? 'border-amber-400/45 bg-amber-400/10'
                        : 'border-white/10 bg-black/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarIcon id={actor?.avatar ?? 'dragon'} size={24} />
                        <span className="truncate text-xs font-bold text-white">
                          {actor?.nickname ?? `Ghế ${entry.seatIndex + 1}`}
                        </span>
                      </div>
                      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                        {getComboDisplayName(entry.combo)}
                      </span>
                    </div>

                    {entry.isChop && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                        <Swords className="h-3 w-3" />
                        <span>
                          CHẶT{victim ? ` ${victim.nickname}` : ''}
                        </span>
                      </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {entry.combo.cards.map((c) => {
                        const red = isRedSuit(c.suit);
                        return (
                          <span
                            key={c.id}
                            className={`font-mono-code rounded border px-1.5 py-0.5 text-[11px] font-extrabold ${
                              red
                                ? 'border-rose-300/35 bg-[#fff9f5] text-[#c9252d]'
                                : 'border-slate-300/40 bg-[#fffdf9] text-[#14181f]'
                            }`}
                          >
                            {rankLabel(c.rank)}
                            {suitSymbol(c.suit)}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
