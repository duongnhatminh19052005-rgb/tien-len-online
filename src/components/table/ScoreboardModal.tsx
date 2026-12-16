import { AnimatePresence, motion } from 'framer-motion';
import { Award, Home, RotateCcw, Trophy } from 'lucide-react';
import React from 'react';
import type { ChopRecord, RoundSeatResult } from '../../engine/types';
import { AvatarIcon } from '../../utils/avatars';
import { PlayingCard } from '../cards/PlayingCard';

interface ScoreboardModalProps {
  open: boolean;
  roundNumber: number;
  mySeat: number;
  isHost: boolean;
  results: RoundSeatResult[] | null;
  chopLog: ChopRecord[];
  onNewRound: () => void;
  onReturnToLobby: () => void;
}

export function ScoreboardModal({
  open,
  roundNumber,
  mySeat,
  isHost,
  results,
  chopLog,
  onNewRound,
  onReturnToLobby,
}: ScoreboardModalProps): React.ReactElement {
  return (
    <AnimatePresence>
      {open && results && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="hud-panel flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-amber-500/15 via-transparent to-emerald-500/10 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 border border-amber-400/35">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-extrabold text-white sm:text-xl">
                    Tổng Kết Ván {roundNumber}
                  </h2>
                  <p className="text-xs text-emerald-200/75">
                    Bảng xếp hạng &amp; điểm phạt Thối / Chặt
                  </p>
                </div>
              </div>
            </div>

            {/* Results List */}
            <div className="space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {results.map((r) => {
                const isWinner = r.placement === 1;
                const isMine = r.seatIndex === mySeat;
                return (
                  <div
                    key={r.seatIndex}
                    className={`rounded-2xl border p-3 sm:p-3.5 transition ${
                      isWinner
                        ? 'border-amber-400/55 bg-amber-400/12'
                        : isMine
                          ? 'border-emerald-400/40 bg-emerald-500/10'
                          : 'border-white/10 bg-black/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                            isWinner
                              ? 'bg-amber-400 text-amber-950'
                              : r.placement === 2
                                ? 'bg-slate-200 text-slate-900'
                                : r.placement === 3
                                  ? 'bg-amber-700/75 text-amber-100'
                                  : 'bg-white/10 text-emerald-100'
                          }`}
                        >
                          {r.placementLabel}
                        </span>
                        <AvatarIcon id={r.avatar} size={36} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-white">
                              {r.nickname}
                            </span>
                            {isMine && (
                              <span className="rounded bg-amber-400/25 px-1.5 py-0.2 text-[10px] font-bold text-amber-200">
                                Bạn
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-1.5 text-[11px]">
                            {r.isToiTrang && (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.2 font-extrabold text-amber-950">
                                <Award className="h-3 w-3" />
                                Tới Trắng: {r.toiTrangLabel}
                              </span>
                            )}
                            {r.isConged && (
                              <span className="rounded bg-red-500/30 px-1.5 py-0.2 font-bold text-red-200">
                                Cóng (-8đ)
                              </span>
                            )}
                            {r.chopDelta !== 0 && (
                              <span
                                className={`rounded px-1.5 py-0.2 font-semibold ${
                                  r.chopDelta > 0
                                    ? 'bg-emerald-500/20 text-emerald-200'
                                    : 'bg-red-500/20 text-red-200'
                                }`}
                              >
                                Chặt: {r.chopDelta > 0 ? `+${r.chopDelta}` : r.chopDelta}đ
                              </span>
                            )}
                            {r.thoiPenalties.map((tp, i) => (
                              <span
                                key={i}
                                className="rounded bg-rose-500/25 px-1.5 py-0.2 font-semibold text-rose-200"
                              >
                                {tp.label} ({tp.points}đ)
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono-code text-base font-extrabold sm:text-lg ${
                            r.roundDelta >= 0
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                          }`}
                        >
                          {r.roundDelta >= 0 ? `+${r.roundDelta}` : r.roundDelta}đ
                        </div>
                        <div className="font-mono-code text-[11px] text-amber-200/80">
                          Tổng: {r.totalScore >= 0 ? `+${r.totalScore}` : r.totalScore}đ
                        </div>
                      </div>
                    </div>

                    {/* Revealed Leftover Cards */}
                    {r.remainingCards.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1 border-t border-white/10 pt-2">
                        {r.remainingCards.map((c) => (
                          <PlayingCard key={c.id} card={c} size="xs" />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {chopLog.length > 0 && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-100">
                  <div className="font-bold text-amber-300 mb-1">
                    Nhật ký Chặt trong ván:
                  </div>
                  <ul className="space-y-0.5">
                    {chopLog.map((c, idx) => (
                      <li key={idx}>• {c.label}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 bg-black/25 px-5 py-3.5">
              {isHost ? (
                <>
                  <button
                    type="button"
                    id="btn-return-lobby"
                    onClick={onReturnToLobby}
                    className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/15 sm:text-sm cursor-pointer"
                  >
                    <Home className="h-4 w-4" />
                    <span>Về Phòng Chờ</span>
                  </button>
                  <button
                    type="button"
                    id="btn-new-round"
                    onClick={onNewRound}
                    className="gold-btn flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold transition sm:text-sm cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Ván Mới</span>
                  </button>
                </>
              ) : (
                <div className="text-xs font-medium text-emerald-100/80">
                  Đang đợi Chủ phòng bắt đầu ván mới...
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
