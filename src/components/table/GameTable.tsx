import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  Copy,
  History,
  LogOut,
  Mic,
  MicOff,
  Palette,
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
import type { ActiveEmote, ActiveTaunt } from '../../hooks/useGameController';
import { soundEngine } from '../../utils/sound';
import { TABLE_THEMES, type TableThemeId } from '../../utils/theme';
import { ActionBar } from './ActionBar';
import { DealingOverlay } from './DealingOverlay';
import { MoveHistoryDrawer } from './MoveHistoryDrawer';
import { OpponentSeat } from './OpponentSeat';
import { PlayerHand } from './PlayerHand';
import { PlayPile } from './PlayPile';
import { RulesModal } from './RulesModal';
import { ScoreboardModal } from './ScoreboardModal';
import { SpecialBanner } from './SpecialBanner';

interface GameTableProps {
  roomState: SanitizedRoomState;
  activeEmotes: Partial<Record<SeatIndex, ActiveEmote>>;
  activeTaunts: Partial<Record<SeatIndex, ActiveTaunt>>;
  activeBanner: GameBanner | null;
  toastMessage: string | null;
  soundMuted: boolean;
  voiceEnabled: boolean;
  tableTheme: TableThemeId;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  onSetTheme: (theme: TableThemeId) => void;
  onLeave: () => void;
  onPlayCards: (cardIds: string[]) => boolean;
  onPassTurn: () => boolean;
  onSendEmote: (emote: EmoteId) => void;
  onSendTaunt: (text: string) => void;
  onNewRound: () => void;
  onReturnToLobby: () => void;
}

export function GameTable({
  roomState,
  activeEmotes,
  activeTaunts,
  activeBanner,
  toastMessage,
  soundMuted,
  voiceEnabled,
  tableTheme,
  onToggleMute,
  onToggleVoice,
  onSetTheme,
  onLeave,
  onPlayCards,
  onPassTurn,
  onSendEmote,
  onSendTaunt,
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [impactBurstKey, setImpactBurstKey] = useState(0);
  const [dealtRound, setDealtRound] = useState(0);
  const [isPlayLocked, setIsPlayLocked] = useState(false);

  const prevRoundRef = useRef(roomState.roundNumber);
  const prevBannerShakeRef = useRef<string | null>(null);
  const playLockUntilRef = useRef(0);
  const playLockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (playLockTimerRef.current !== null) {
        window.clearTimeout(playLockTimerRef.current);
      }
    };
  }, []);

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

  // Trigger 250ms table screen-shake + golden particle burst on dramatic chops/combos
  useEffect(() => {
    if (
      activeBanner &&
      (activeBanner.kind === 'CHOP' ||
        activeBanner.kind === 'DOUBLE_CHOP' ||
        activeBanner.kind === 'FOUR_OF_A_KIND' ||
        activeBanner.kind === 'FOUR_CONSECUTIVE_PAIRS' ||
        activeBanner.kind === 'TOI_TRANG') &&
      activeBanner.id !== prevBannerShakeRef.current
    ) {
      prevBannerShakeRef.current = activeBanner.id;
      const startTimer = window.setTimeout(() => {
        setShaking(true);
        setImpactBurstKey((k) => k + 1);
      }, 0);
      const stopTimer = window.setTimeout(() => {
        setShaking(false);
      }, 260);
      return () => {
        window.clearTimeout(startTimer);
        window.clearTimeout(stopTimer);
      };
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
    const now = Date.now();
    if (isDealing || isPlayLocked || now < playLockUntilRef.current) {
      return;
    }
    if (selectedIds.size === 0 || (!canPlaySelected && !canOutOfTurnChop)) {
      return;
    }

    playLockUntilRef.current = now + 400;
    setIsPlayLocked(true);
    if (playLockTimerRef.current !== null) {
      window.clearTimeout(playLockTimerRef.current);
    }
    playLockTimerRef.current = window.setTimeout(() => {
      playLockTimerRef.current = null;
      setIsPlayLocked(false);
    }, 400);

    const ok = onPlayCards([...selectedIds]);
    if (ok) {
      setSelectedIds(new Set());
      setHintIndex(-1);
    }
  }, [
    canOutOfTurnChop,
    canPlaySelected,
    isDealing,
    isPlayLocked,
    onPlayCards,
    selectedIds,
  ]);

  const handlePass = useCallback(() => {
    if (!isMyTurn || roomState.tableCombo === null) return;
    const ok = onPassTurn();
    if (ok) {
      setSelectedIds(new Set());
      setHintIndex(-1);
    }
  }, [isMyTurn, onPassTurn, roomState.tableCombo]);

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
      if (rulesOpen || historyOpen || themeMenuOpen) {
        if (e.key === 'Escape') {
          setRulesOpen(false);
          setHistoryOpen(false);
          setThemeMenuOpen(false);
        }
        return;
      }
      if (roomState.phase !== 'PLAYING') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (canPlaySelected || canOutOfTurnChop) {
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
    historyOpen,
    isMyTurn,
    roomState.phase,
    roomState.tableCombo,
    rulesOpen,
    themeMenuOpen,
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

  const currentThemeDef =
    TABLE_THEMES.find((t) => t.id === tableTheme) ?? TABLE_THEMES[0];

  return (
    <div
      className={`felt-table flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-2 pt-2 pb-2 sm:px-5 sm:pt-3 sm:pb-3 ${
        shaking ? 'animate-chop-shake' : ''
      }`}
    >
      {/* Top HUD Bar */}
      <header className="relative z-30 mx-auto flex w-full max-w-6xl items-center justify-between gap-1 sm:gap-2">
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onLeave}
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 px-2 py-1.5 text-xs font-semibold text-emerald-100 backdrop-blur-md transition hover:bg-white/15 sm:px-2.5 cursor-pointer"
            title="Rời bàn"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Thoát</span>
          </button>

          <button
            type="button"
            onClick={handleCopyInvite}
            className="flex items-center gap-1 rounded-xl border border-amber-400/30 bg-black/40 px-2 py-1.5 text-[11px] font-bold text-amber-200 backdrop-blur-md transition hover:bg-amber-400/15 sm:gap-1.5 sm:px-2.5 sm:text-xs cursor-pointer"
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

          <span className="whitespace-nowrap rounded-xl border border-white/10 bg-black/35 px-2 py-1.5 text-[10px] font-bold text-emerald-100 sm:px-2.5 sm:text-[11px]">
            Ván {roomState.roundNumber}
          </span>
        </div>

        <div className="relative flex shrink-0 items-center gap-1 sm:gap-1.5">
          <span className="hidden sm:inline-flex whitespace-nowrap rounded-xl border border-amber-400/25 bg-black/40 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 backdrop-blur-md">
            {ruleText}
          </span>

          {/* Collapsible Move History Drawer Toggle */}
          <button
            type="button"
            id="btn-move-history"
            onClick={() => {
              setHistoryOpen((v) => !v);
              setThemeMenuOpen(false);
            }}
            className={`relative flex items-center gap-1 rounded-xl border p-1.5 text-xs font-bold backdrop-blur-md transition sm:px-2 cursor-pointer ${
              historyOpen
                ? 'border-amber-400/60 bg-amber-400/20 text-amber-200'
                : 'border-white/10 bg-black/40 text-emerald-100 hover:bg-white/15'
            }`}
            title="Lịch sử đánh & Heo đã ra"
            aria-label="Lịch sử đánh"
          >
            <History className="h-4 w-4 text-amber-300" />
            <span className="hidden md:inline">Lịch sử</span>
            {roomState.tablePlayHistory.length > 0 && (
              <span className="font-mono-code absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-extrabold text-amber-950 shadow sm:static sm:h-auto sm:min-w-0 sm:bg-amber-400/25 sm:px-1.5 sm:text-[10px] sm:text-amber-200">
                {roomState.tablePlayHistory.length}
              </span>
            )}
          </button>

          {/* Table Felt Theme Switcher */}
          <div className="relative">
            <button
              type="button"
              id="btn-theme-switcher"
              onClick={() => {
                setThemeMenuOpen((v) => !v);
                setHistoryOpen(false);
              }}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 p-1.5 text-emerald-100 backdrop-blur-md transition hover:bg-white/15 sm:px-2 cursor-pointer"
              title={`Đổi mặt bàn (${currentThemeDef.label})`}
              aria-label="Đổi màu bàn"
            >
              <Palette className="h-4 w-4 text-amber-300" />
              <span
                className="hidden h-2.5 w-2.5 rounded-full border border-white/40 sm:inline-block"
                style={{ backgroundColor: currentThemeDef.swatch }}
              />
            </button>

            <AnimatePresence>
              {themeMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.95 }}
                  className="hud-panel absolute right-0 top-full mt-2 w-48 rounded-2xl p-1.5 shadow-2xl z-50"
                >
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-200/65">
                    Mặt bàn bài
                  </div>
                  {TABLE_THEMES.map((th) => {
                    const active = tableTheme === th.id;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        data-theme-option={th.id}
                        onClick={() => {
                          onSetTheme(th.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-amber-400/20 text-amber-200'
                            : 'text-emerald-50 hover:bg-white/10'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/40"
                            style={{ backgroundColor: th.swatch }}
                          />
                          <span>{th.label}</span>
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-amber-300" />}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Voice Callout Toggle */}
          <button
            type="button"
            id="btn-toggle-voice"
            onClick={onToggleVoice}
            className="rounded-xl border border-white/10 bg-black/40 p-1.5 text-emerald-100 backdrop-blur-md transition hover:bg-white/15 cursor-pointer"
            title={voiceEnabled ? 'Tắt giọng đọc' : 'Bật giọng đọc'}
            aria-label={voiceEnabled ? 'Tắt giọng đọc' : 'Bật giọng đọc'}
          >
            {voiceEnabled ? (
              <Mic className="h-4 w-4 text-amber-300" />
            ) : (
              <MicOff className="h-4 w-4 text-white/45" />
            )}
          </button>

          {/* SFX Mute Toggle */}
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
            taunt={activeTaunts[topSeatIdx]}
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
              taunt={activeTaunts[leftSeatIdx]}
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
              impactBurstKey={impactBurstKey}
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
              taunt={activeTaunts[rightSeatIdx]}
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
          canPlaySelected={canPlaySelected && !isDealing && !isPlayLocked}
          canOutOfTurnChop={canOutOfTurnChop && !isDealing && !isPlayLocked}
          selectedCombo={selectedCombo}
          selectedCount={selectedCards.length}
          sortMode={sortMode}
          hasHint={validMoves.length > 0 && !isDealing}
          turnSeq={roomState.turnSeq}
          turnDurationMs={roomState.turnDurationMs}
          turnRemainingMs={roomState.turnRemainingMs}
          myEmote={activeEmotes[mySeat]}
          myTaunt={activeTaunts[mySeat]}
          onSort={handleSort}
          onHint={handleHint}
          onPass={handlePass}
          onPlay={handlePlay}
          onSendEmote={onSendEmote}
          onSendTaunt={onSendTaunt}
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
        />
      </footer>

      {/* Collapsible Move History Drawer */}
      <MoveHistoryDrawer
        open={historyOpen}
        history={roomState.tablePlayHistory}
        playedTwos={roomState.playedTwos}
        seats={roomState.seats}
        onClose={() => setHistoryOpen(false)}
      />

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
