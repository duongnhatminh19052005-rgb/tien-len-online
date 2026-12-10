import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpDown, Lightbulb, Send, SkipForward, Smile, Zap } from 'lucide-react';
import React, { useState } from 'react';
import { getComboDisplayName } from '../../engine/combinations';
import type { EmoteId, EvaluatedCombo, SanitizedSeat } from '../../engine/types';
import type { ActiveEmote } from '../../hooks/useGameController';
import { AvatarIcon } from '../../utils/avatars';
import { TurnRing } from './TurnRing';

const EMOTES: EmoteId[] = ['😂', '🔥', '😱', '👏', '🐷'];

interface ActionBarProps {
  mySeat: SanitizedSeat;
  isMyTurn: boolean;
  canPass: boolean;
  canPlaySelected: boolean;
  canOutOfTurnChop: boolean;
  selectedCombo: EvaluatedCombo | null;
  selectedCount: number;
  sortMode: 'rank' | 'suit';
  hasHint: boolean;
  turnSeq: number;
  turnDurationMs: number;
  turnRemainingMs: number;
  myEmote?: ActiveEmote;
  onSort: () => void;
  onHint: () => void;
  onPass: () => void;
  onPlay: () => void;
  onSendEmote: (emote: EmoteId) => void;
}

export function ActionBar({
  mySeat,
  isMyTurn,
  canPass,
  canPlaySelected,
  canOutOfTurnChop,
  selectedCombo,
  selectedCount,
  sortMode,
  hasHint,
  turnSeq,
  turnDurationMs,
  turnRemainingMs,
  myEmote,
  onSort,
  onHint,
  onPass,
  onPlay,
  onSendEmote,
}: ActionBarProps): React.ReactElement {
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);

  return (
    <div className="relative z-20 mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 px-2 sm:px-4">
      {/* Local Player Mini HUD + Emote Picker */}
      <div className="relative flex items-center gap-2 rounded-2xl border border-white/10 bg-black/40 px-2.5 py-1.5 backdrop-blur-md">
        <TurnRing
          active={isMyTurn}
          turnSeq={turnSeq}
          durationMs={turnDurationMs}
          initialRemainingMs={turnRemainingMs}
          size={40}
          strokeWidth={3}
        >
          <AvatarIcon id={mySeat.avatar} size={32} />
        </TurnRing>

        <div className="hidden xs:block sm:block leading-tight">
          <div className="max-w-[96px] truncate text-xs font-bold text-white">
            {mySeat.nickname}
          </div>
          <div className="font-mono-code text-[10px] font-semibold text-amber-300">
            {mySeat.score >= 0 ? `+${mySeat.score}` : mySeat.score}đ
          </div>
        </div>

        <button
          type="button"
          id="btn-emote-menu"
          onClick={() => setEmoteMenuOpen((v) => !v)}
          className="ml-0.5 rounded-xl border border-white/10 bg-white/10 p-1.5 text-amber-200 transition hover:bg-white/20 cursor-pointer"
          title="Gửi biểu cảm"
          aria-label="Gửi biểu cảm"
        >
          <Smile className="h-4 w-4" />
        </button>

        {/* My Floating Emote */}
        <AnimatePresence>
          {myEmote && (
            <motion.div
              key={myEmote.id}
              initial={{ opacity: 0, scale: 0.4, y: 8 }}
              animate={{ opacity: 1, scale: 1.1, y: -38 }}
              exit={{ opacity: 0, scale: 0.7, y: -52 }}
              className="pointer-events-none absolute left-3 top-0 z-40 flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-300/45 bg-[#082219]/95 text-2xl shadow-xl"
            >
              {myEmote.emote}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Emote Popover */}
        <AnimatePresence>
          {emoteMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.94 }}
              className="hud-panel absolute bottom-full left-0 mb-2 flex items-center gap-1 rounded-2xl p-1.5 z-50"
            >
              {EMOTES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onSendEmote(em);
                    setEmoteMenuOpen(false);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-xl transition hover:scale-115 hover:bg-white/10 cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Gameplay Buttons */}
      <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:gap-2">
        <button
          type="button"
          id="btn-sort-cards"
          onClick={onSort}
          className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/40 px-2.5 py-2 text-xs font-bold text-emerald-100 transition hover:bg-white/15 sm:px-3.5 cursor-pointer"
          title="Xếp bài (Phím S)"
        >
          <ArrowUpDown className="h-3.5 w-3.5 text-amber-300" />
          <span>Xếp: {sortMode === 'rank' ? 'Số' : 'Chất'}</span>
        </button>

        <button
          type="button"
          id="btn-hint-cards"
          disabled={!hasHint}
          onClick={onHint}
          className="flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3.5 cursor-pointer"
          title="Gợi ý bộ bài hợp lệ (Phím H)"
        >
          <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
          <span>Gợi ý</span>
        </button>

        <button
          type="button"
          id="btn-pass-turn"
          disabled={!isMyTurn || !canPass}
          onClick={onPass}
          className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35 sm:px-4 cursor-pointer"
          title="Bỏ lượt (Phím Esc)"
        >
          <SkipForward className="h-3.5 w-3.5" />
          <span>Bỏ lượt</span>
        </button>

        <button
          type="button"
          id="btn-play-cards"
          disabled={!canPlaySelected && !canOutOfTurnChop}
          onClick={onPlay}
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition sm:px-5 sm:text-sm ${
            canOutOfTurnChop
              ? 'bg-gradient-to-r from-red-500 to-amber-500 text-white shadow-[0_0_24px_rgba(239,68,68,0.6)] animate-pulse cursor-pointer'
              : canPlaySelected
                ? 'gold-btn cursor-pointer'
                : 'border border-white/10 bg-white/5 text-white/40 cursor-not-allowed'
          }`}
          title="Đánh bài (Phím Space)"
        >
          {canOutOfTurnChop ? (
            <>
              <Zap className="h-4 w-4 fill-current" />
              <span>Chặt 4 Đôi Thông!</span>
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              <span>
                {selectedCombo
                  ? `Đánh (${getComboDisplayName(selectedCombo)})`
                  : selectedCount > 0
                    ? 'Bài không hợp lệ'
                    : 'Đánh'}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
