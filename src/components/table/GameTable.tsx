import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  Copy,
  LogOut,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canBeat,
  evaluateCombo,
  getValidBeatingMoves,
} from '../../engine/combinations';
import { sortCards } from '../../engine/deck';
import type {
  Card,
  EmoteId,
  GameBanner,
  SanitizedRoomState,
  SeatIndex,
} from '../../engine/types';
import type { ActiveEmote } from '../../hooks/useGameController';
import { soundEngine } from '../../utils/sound';
import { ActionBar } from './ActionBar';
import { DealingOverlay } from './DealingOverlay';
import { OpponentSeat } from './OpponentSeat';
import { PlayerHand } from './PlayerHand';
import { PlayPile } from './PlayPile';
import { RulesModal } from './RulesModal';
import { ScoreboardModal } from './ScoreboardModal';
import { SpecialBanner } from './SpecialBanner';

interface GameTableProps {
  roomState: SanitizedRoomState;
  activeEmotes: Partial<Record<SeatIndex, ActiveEmote>>;
  activeBanner: GameBanner | null;
  toastMessage: string | null;
  soundMuted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
  onPlayCards: (cardIds: string[]) => boolean;
  onPassTurn: () => boolean;
  onSendEmote: (emote: EmoteId) => void;
  onNewRound: () => void;
  onReturnToLobby: () => void;
}

export function GameTable({
  roomState,
  activeEmotes,
  activeBanner,
  toastMessage,
  soundMuted,
  onToggleMute,
  onLeave,
  onPlayCards,
  onPassTurn,
  onSendEmote,
  onNewRound,
  onReturnToLobby,
}: GameTableProps): React.ReactElement {
  const [sortMode, setSortMode] = useState<'rank' | 'suit'>('rank');
  const [orderedHand, setOrderedHand] = useState<Card[]>(() =>
    sortCards(roomState.myHand, 'rank'),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [hintIndex, setHintIndex] = useState<number>(-1);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [dealtRound, setDealtRound] = useState(0);

  const prevRoundRef = useRef(roomState.roundNumber);
  const prevBannerShakeRef = useRef<string | null>(null);

  const isDealing =
    roomState.phase === 'PLAYING' &&
    roomState.roundNumber > 0 &&
    dealtRound !== roomState.roundNumber;

  useEffect(() => {
    if (roomState.phase !== 'PLAYING' || roomState.roundNumber <= 0) return;
    const targetRound = roomState.roundNumber;
    const timer = window.setTimeout(() => {
      setDealtRound(targetRound);
    }, 820);
    return () => window.clearTimeout(timer);
  }, [roomState.phase, roomState.roundNumber]);

  const activeSeats = useMemo(
    () =>
      roomState.seats
        .filter((s) => s.slotType !== 'OPEN')
        .map((s) => s.seatIndex),
    [roomState.seats],
  );

  // Sync orderedHand while preserving manual drag order across card plays
  useEffect(() => {
    const serverIds = new Set(roomState.myHand.map((c) => c.id));

    if (roomState.roundNumber !== prevRoundRef.current) {
      prevRoundRef.current = roomState.roundNumber;
      setOrderedHand(sortCards(roomState.myHand, sortMode));
      setSelectedIds(new Set());
      setHintIndex(-1);
      return;
    }

    setOrderedHand((prev) => {
      const kept = prev.filter((c) => serverIds.has(c.id));
      const keptIds = new Set(kept.map((c) => c.id));
      const added = roomState.myHand.filter((c) => !keptIds.has(c.id));
      if (added.length > 0 && kept.length === 0) {
        return sortCards(roomState.myHand, sortMode);
      }
      return added.length > 0 ? [...kept, ...added] : kept;
    });

    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (serverIds.has(id)) next.add(id);
      }
      return next;
    });
    setHintIndex(-1);
  }, [roomState.myHand, roomState.roundNumber, sortMode]);

  // Trigger chop micro-shake on Chặt banners
  useEffect(() => {
    if (
      activeBanner &&
      (activeBanner.kind === 'CHOP' ||
        activeBanner.kind === 'DOUBLE_CHOP' ||
        activeBanner.kind === 'TOI_TRANG') &&
      activeBanner.id !== prevBannerShakeRef.current
    ) {
      prevBannerShakeRef.current = activeBanner.id;
      setShakeKey((k) => k + 1);
    }
  }, [activeBanner]);

  const mySeat = roomState.mySeat;
  const isMyTurn =
    roomState.phase === 'PLAYING' && roomState.currentTurnSeat === mySeat;
  const mySeatInfo = roomState.seats[mySeat];

  const rightSeatIdx = ((mySeat + 1) % 4) as SeatIndex;
  const topSeatIdx = ((mySeat + 2) % 4) as SeatIndex;
  const leftSeatIdx = ((mySeat + 3) % 4) as SeatIndex;

  const validMoves = useMemo(() => {
    if (roomState.phase !== 'PLAYING' || orderedHand.length === 0) return [];
    if (isMyTurn) {
      return getValidBeatingMoves(
        orderedHand,
        roomState.tableCombo,
        roomState.rules,
        { mustIncludeCardId: roomState.mustIncludeCardId },
      );
    }
    if (
      roomState.rules.region === 'TLMN' &&
      roomState.tableCombo !== null &&
      roomState.lastPlayedBy !== mySeat &&
      mySeatInfo.finishRank === null
    ) {
      return getValidBeatingMoves(
        orderedHand,
        roomState.tableCombo,
        roomState.rules,
        { isOutOfTurn: true },
      );
    }
    return [];
  }, [
    isMyTurn,
    mySeat,
    mySeatInfo.finishRank,
    orderedHand,
    roomState.lastPlayedBy,
    roomState.mustIncludeCardId,
    roomState.phase,
    roomState.rules,
    roomState.tableCombo,
  ]);

  const selectedCards = useMemo(
    () => orderedHand.filter((c) => selectedIds.has(c.id)),
    [orderedHand, selectedIds],
  );

  const selectedCombo = useMemo(
    () => evaluateCombo(selectedCards),
    [selectedCards],
  );

  const canPlaySelected = useMemo(() => {
    if (!isMyTurn || !selectedCombo) return false;
    if (roomState.tableCombo === null) {
      if (
        roomState.mustIncludeCardId &&
        !selectedCombo.cards.some((c) => c.id === roomState.mustIncludeCardId)
      ) {
        return false;
      }
      return true;
    }
    return canBeat(selectedCombo, roomState.tableCombo, roomState.rules, {
      isOutOfTurn: false,
    });
  }, [isMyTurn, roomState.mustIncludeCardId, roomState.rules, roomState.tableCombo, selectedCombo]);

  const canOutOfTurnChop = useMemo(() => {
    if (
      isMyTurn ||
      roomState.phase !== 'PLAYING' ||
      roomState.rules.region !== 'TLMN' ||
      roomState.tableCombo === null ||
      roomState.lastPlayedBy === mySeat ||
      mySeatInfo.finishRank !== null ||
      !selectedCombo
    ) {
      return false;
    }
    return canBeat(selectedCombo, roomState.tableCombo, roomState.rules, {
      isOutOfTurn: true,
    });
  }, [
    isMyTurn,
    mySeat,
    mySeatInfo.finishRank,
    roomState.lastPlayedBy,
    roomState.phase,
    roomState.rules,
    roomState.tableCombo,
    selectedCombo,
  ]);

  const hasOutOfTurnChop = !isMyTurn && validMoves.length > 0;

  const hintedIds = useMemo(() => {
    if (hintIndex < 0 || hintIndex >= validMoves.length) {
      return new Set<string>();
    }
    return new Set(validMoves[hintIndex].cards.map((c) => c.id));
  }, [hintIndex, validMoves]);

  const handleToggleCard = useCallback((cardId: string) => {
    setHintIndex(-1);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  }, []);

  const handleReorder = useCallback((fromIdx: number, toIdx: number) => {
    setOrderedHand((prev) => {
      if (
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= prev.length ||
        toIdx >= prev.length ||
        fromIdx === toIdx
      ) {
        return prev;
      }
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
  }, []);

  const handleSort = useCallback(() => {
    const nextMode = sortMode === 'rank' ? 'suit' : 'rank';
    setSortMode(nextMode);
    setOrderedHand((prev) => sortCards(prev, nextMode));
    setHintIndex(-1);
    soundEngine.playCardSelect();
  }, [sortMode]);

  const handleHint = useCallback(() => {
    if (validMoves.length === 0) return;
    const nextIdx = (hintIndex + 1) % validMoves.length;
    setHintIndex(nextIdx);
    const nextMove = validMoves[nextIdx];
    setSelectedIds(new Set(nextMove.cards.map((c) => c.id)));
    soundEngine.playCardSelect();
  }, [hintIndex, validMoves]);

  const handlePlay = useCallback(() => {
    let idsToPlay: string[] = [];
    if (hasOutOfTurnChop && !canOutOfTurnChop && validMoves.length > 0) {
      idsToPlay = validMoves[0].cards.map((c) => c.id);
    } else if (selectedIds.size > 0) {
      idsToPlay = [...selectedIds];
    } else {
      return;
    }
    const ok = onPlayCards(idsToPlay);
    if (ok) {
      setSelectedIds(new Set());
      setHintIndex(-1);
    }
  }, [canOutOfTurnChop, hasOutOfTurnChop, onPlayCards, selectedIds, validMoves]);

  const handlePass = useCallback(() => {
    if (!isMyTurn || roomState.tableCombo === null) return;
    const ok = onPassTurn();
    if (ok) {
      setSelectedIds(new Set());
      setHintIndex(-1);
    }
  }, [isMyTurn, onPassTurn, roomState.tableCombo]);

  const handleInstantCardPlay = useCallback(
    (cardId: string) => {
      const idsToPlay =
        selectedIds.has(cardId) && selectedIds.size > 1
          ? [...selectedIds]
          : [cardId];
      const ok = onPlayCards(idsToPlay);
      if (ok) {
        setSelectedIds(new Set());
        setHintIndex(-1);
      }
    },
    [onPlayCards, selectedIds],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (rulesOpen) {
        if (e.key === 'Escape') setRulesOpen(false);
        return;
      }
      if (roomState.phase !== 'PLAYING') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (canPlaySelected || canOutOfTurnChop || hasOutOfTurnChop) {
          handlePlay();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (isMyTurn && roomState.tableCombo !== null) {
          handlePass();
        } else {
          setSelectedIds(new Set());
        }
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleHint();
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleSort();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canOutOfTurnChop,
    canPlaySelected,
    handleHint,
    handlePass,
    handlePlay,
    handleSort,
    hasOutOfTurnChop,
    isMyTurn,
    roomState.phase,
    roomState.tableCombo,
    rulesOpen,
  ]);

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomState.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const ruleText =
    roomState.rules.region === 'TLMN'
      ? 'Miền Nam'
      : `Miền Trung · ${
          roomState.rules.tlmtSubRule === 'SAME_SUIT' ? 'Đồng Chất' : 'Đồng Màu'
        }`;

  return (
    <div
      key={shakeKey}
      className={`felt-table flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-2 pt-2 pb-2 sm:px-5 sm:pt-3 sm:pb-3 ${
        shakeKey > 0 ? 'animate-chop-shake' : ''
      }`}
    >
      {/* Top HUD Bar */}
      <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onLeave}
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 backdrop-blur-md transition hover:bg-white/15 cursor-pointer"
            title="Rời bàn"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Thoát</span>
          </button>

          <button
            type="button"
            onClick={handleCopyInvite}
            className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-black/40 px-2.5 py-1.5 text-xs font-bold text-amber-200 backdrop-blur-md transition hover:bg-amber-400/15 cursor-pointer"
            title="Sao chép link mời bạn"
          >
            <span className="font-mono-code tracking-wider">
              {roomState.roomCode}
            </span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <Copy className="h-3.5 w-3.5 opacity-80" />
            )}
          </button>

          <span className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5 text-[11px] font-bold text-emerald-100">
            Ván {roomState.roundNumber}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="rounded-xl border border-amber-400/25 bg-black/40 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 backdrop-blur-md">
            {ruleText}
          </span>

          <button
            type="button"
            id="btn-toggle-sound"
            onClick={onToggleMute}
            className="rounded-xl border border-white/10 bg-black/40 p-1.5 text-emerald-100 backdrop-blur-md transition hover:bg-white/15 cursor-pointer"
            title={soundMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            aria-label={soundMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {soundMuted ? (
              <VolumeX className="h-4 w-4 text-rose-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-300" />
            )}
          </button>

          <button
            type="button"
            id="btn-open-rules"
            onClick={() => setRulesOpen(true)}
            className="rounded-xl border border-white/10 bg-black/40 p-1.5 text-emerald-100 backdrop-blur-md transition hover:bg-white/15 cursor-pointer"
            title="Luật chơi"
            aria-label="Luật chơi"
          >
            <BookOpen className="h-4 w-4 text-amber-300" />
          </button>
        </div>
      </header>

      {/* Center Play Arena */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-between py-1 sm:py-2 min-h-0">
        <DealingOverlay
          active={isDealing}
          roundNumber={roomState.roundNumber}
          mySeat={mySeat}
          activeSeats={activeSeats}
        />

        {/* Top Opponent (Seat +2) */}
        <div className="flex w-full justify-center">
          <OpponentSeat
            seat={roomState.seats[topSeatIdx]}
            position="top"
            isTurn={
              roomState.phase === 'PLAYING' &&
              roomState.currentTurnSeat === topSeatIdx
            }
            isDealing={isDealing}
            turnSeq={roomState.turnSeq}
            turnDurationMs={roomState.turnDurationMs}
            turnRemainingMs={roomState.turnRemainingMs}
            emote={activeEmotes[topSeatIdx]}
          />
        </div>

        {/* Middle Row: Left Opponent | PlayPile | Right Opponent */}
        <div className="flex w-full flex-1 items-center justify-between gap-1 sm:gap-4 min-h-0">
          <div className="flex items-center justify-start">
            <OpponentSeat
              seat={roomState.seats[leftSeatIdx]}
              position="left"
              isTurn={
                roomState.phase === 'PLAYING' &&
                roomState.currentTurnSeat === leftSeatIdx
              }
              isDealing={isDealing}
              turnSeq={roomState.turnSeq}
              turnDurationMs={roomState.turnDurationMs}
              turnRemainingMs={roomState.turnRemainingMs}
              emote={activeEmotes[leftSeatIdx]}
            />
          </div>

          <div className="flex flex-1 items-center justify-center min-w-0">
            <PlayPile
              tableCombo={roomState.tableCombo}
              tablePlayHistory={roomState.tablePlayHistory}
              seats={roomState.seats}
              lastPlayedBy={roomState.lastPlayedBy}
              mustIncludeCardId={roomState.mustIncludeCardId}
              isMyTurn={isMyTurn}
              mySeat={mySeat}
              isDealing={isDealing}
            />
          </div>

          <div className="flex items-center justify-end">
            <OpponentSeat
              seat={roomState.seats[rightSeatIdx]}
              position="right"
              isTurn={
                roomState.phase === 'PLAYING' &&
                roomState.currentTurnSeat === rightSeatIdx
              }
              isDealing={isDealing}
              turnSeq={roomState.turnSeq}
              turnDurationMs={roomState.turnDurationMs}
              turnRemainingMs={roomState.turnRemainingMs}
              emote={activeEmotes[rightSeatIdx]}
            />
          </div>
        </div>
      </main>

      {/* Bottom Controls + Local Fanned Hand */}
      <footer className="relative z-20 flex w-full flex-col gap-1.5 sm:gap-2">
        <ActionBar
          mySeat={mySeatInfo}
          isMyTurn={isMyTurn && !isDealing}
          canPass={roomState.tableCombo !== null}
          canPlaySelected={canPlaySelected && !isDealing}
          canOutOfTurnChop={(canOutOfTurnChop || hasOutOfTurnChop) && !isDealing}
          selectedCombo={selectedCombo}
          selectedCount={selectedCards.length}
          sortMode={sortMode}
          hasHint={validMoves.length > 0 && !isDealing}
          turnSeq={roomState.turnSeq}
          turnDurationMs={roomState.turnDurationMs}
          turnRemainingMs={roomState.turnRemainingMs}
          myEmote={activeEmotes[mySeat]}
          onSort={handleSort}
          onHint={handleHint}
          onPass={handlePass}
          onPlay={handlePlay}
          onSendEmote={onSendEmote}
        />

        <PlayerHand
          cards={orderedHand}
          roundNumber={roomState.roundNumber}
          isDealing={isDealing}
          selectedIds={selectedIds}
          hintedIds={hintedIds}
          mustIncludeCardId={
            isMyTurn ? roomState.mustIncludeCardId : null
          }
          onToggleCard={handleToggleCard}
          onReorder={handleReorder}
          onSwipePlay={handleInstantCardPlay}
          onDoubleClickCard={handleInstantCardPlay}
        />
      </footer>

      {/* Action Validation / Info Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-none fixed bottom-44 left-1/2 z-50 -translate-x-1/2 rounded-full border border-amber-400/50 bg-[#1a1405]/95 px-4 py-2 text-xs font-bold text-amber-200 shadow-2xl sm:text-sm"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Special Event Banner */}
      <SpecialBanner banner={activeBanner} />

      {/* Round-End Scoreboard Modal */}
      <ScoreboardModal
        open={roomState.phase === 'ROUND_END'}
        roundNumber={roomState.roundNumber}
        mySeat={mySeat}
        isHost={mySeat === 0}
        results={roomState.roundResults}
        chopLog={roomState.chopLog}
        onNewRound={onNewRound}
        onReturnToLobby={onReturnToLobby}
      />

      {/* Rules Reference Modal */}
      <RulesModal
        open={rulesOpen}
        initialRegion={roomState.rules.region}
        onClose={() => setRulesOpen(false)}
      />
    </div>
  );
}
