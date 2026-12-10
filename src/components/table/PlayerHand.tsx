import { AnimatePresence, motion } from 'framer-motion';
import React, { useEffect, useRef, useState } from 'react';
import type { Card } from '../../engine/types';
import { soundEngine } from '../../utils/sound';
import { PlayingCard } from '../cards/PlayingCard';

interface PlayerHandProps {
  cards: Card[];
  roundNumber: number;
  isDealing: boolean;
  selectedIds: Set<string>;
  hintedIds: Set<string>;
  mustIncludeCardId: string | null;
  onToggleCard: (cardId: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onSwipePlay: (cardId: string) => void;
  onDoubleClickCard: (cardId: string) => void;
}

interface DragState {
  cardId: string;
  index: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  mode: 'pending' | 'reorder' | 'swipe';
}

export function PlayerHand({
  cards,
  roundNumber,
  isDealing,
  selectedIds,
  hintedIds,
  mustIncludeCardId,
  onToggleCard,
  onReorder,
  onSwipePlay,
  onDoubleClickCard,
}: PlayerHandProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 390,
  );
  const [drag, setDrag] = useState<DragState | null>(null);
  const [revealedRound, setRevealedRound] = useState(0);
  const suppressClickRef = useRef(false);

  const isInitialDealReveal = revealedRound !== roundNumber;

  useEffect(() => {
    if (isDealing || roundNumber <= 0) return;
    const target = roundNumber;
    const timer = window.setTimeout(() => {
      setRevealedRound(target);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [isDealing, roundNumber]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      setContainerWidth(el.clientWidth || window.innerWidth);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cardWidth =
    containerWidth < 540 ? 58 : containerWidth < 820 ? 74 : 84;
  const maxStep = Math.round(cardWidth * 0.62);
  const available = Math.max(240, containerWidth - 16);
  const step =
    cards.length <= 1
      ? 0
      : Math.min(
          maxStep,
          Math.max(19, Math.floor((available - cardWidth) / (cards.length - 1))),
        );
  const totalWidth =
    cards.length === 0 ? 0 : cardWidth + step * (cards.length - 1);
  const centerIdx = (cards.length - 1) / 2;

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    card: Card,
    idx: number,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      cardId: card.id,
      index: idx,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      mode: 'pending',
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const rawDx = e.clientX - drag.startX;
    const rawDy = e.clientY - drag.startY;
    const dist = Math.hypot(rawDx, rawDy);

    let nextMode = drag.mode;
    if (nextMode === 'pending' && dist > 10) {
      if (rawDy < -18 && Math.abs(rawDy) > Math.abs(rawDx) * 1.15) {
        nextMode = 'swipe';
      } else {
        nextMode = 'reorder';
      }
      suppressClickRef.current = true;
    }

    if (nextMode === 'reorder' && step > 0) {
      const threshold = Math.max(18, step * 0.72);
      if (rawDx > threshold && drag.index < cards.length - 1) {
        onReorder(drag.index, drag.index + 1);
        setDrag({
          ...drag,
          index: drag.index + 1,
          startX: e.clientX,
          startY: e.clientY,
          dx: 0,
          dy: 0,
          mode: 'reorder',
        });
        return;
      }
      if (rawDx < -threshold && drag.index > 0) {
        onReorder(drag.index, drag.index - 1);
        setDrag({
          ...drag,
          index: drag.index - 1,
          startX: e.clientX,
          startY: e.clientY,
          dx: 0,
          dy: 0,
          mode: 'reorder',
        });
        return;
      }
    }

    setDrag({
      ...drag,
      dx: rawDx,
      dy: rawDy,
      mode: nextMode,
    });
  };

  const handlePointerUp = () => {
    if (!drag) return;
    const finished = drag;
    setDrag(null);

    if (finished.mode === 'swipe' && finished.dy < -46) {
      onSwipePlay(finished.cardId);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
      return;
    }

    if (finished.mode === 'pending') {
      soundEngine.playCardSelect();
      onToggleCard(finished.cardId);
    }

    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 60);
  };

  return (
    <div
      ref={containerRef}
      className="relative flex h-[116px] sm:h-[138px] md:h-[154px] w-full items-end justify-center select-none overflow-visible px-2 pb-1"
    >
      {isDealing ? null : cards.length === 0 ? (
        <div className="mb-6 rounded-full border border-amber-300/30 bg-black/30 px-4 py-1.5 text-xs font-semibold text-amber-200">
          Bạn đã hết bài!
        </div>
      ) : (
        <div
          key={`hand-r-${roundNumber}`}
          className="relative h-[94px] sm:h-[116px] md:h-[132px]"
          style={{ width: totalWidth }}
        >
          <AnimatePresence initial={true}>
            {cards.map((card, idx) => {
              const isSelected = selectedIds.has(card.id);
              const isHinted = hintedIds.has(card.id);
              const isMustPlay = mustIncludeCardId === card.id;
              const isDraggingThis = drag?.cardId === card.id;

              const offsetFromCenter = idx - centerIdx;
              const rot =
                isDraggingThis && drag.mode !== 'pending'
                  ? 0
                  : offsetFromCenter * (containerWidth < 540 ? 0.65 : 1.05);
              const archY =
                isDraggingThis && drag.mode !== 'pending'
                  ? 0
                  : Math.abs(offsetFromCenter) * (containerWidth < 540 ? 0.6 : 1.1);

              const liftY = isSelected ? -18 : isHinted ? -11 : 0;
              const dragX =
                isDraggingThis && drag.mode === 'reorder' ? drag.dx : 0;
              const dragY =
                isDraggingThis && drag.mode === 'swipe'
                  ? Math.max(-96, Math.min(10, drag.dy))
                  : 0;

              return (
                <motion.div
                  key={card.id}
                  initial={{ opacity: 0, y: -90, scale: 0.72, left: idx * step }}
                  animate={{ opacity: 1, y: 0, scale: 1, left: idx * step }}
                  exit={{
                    opacity: 0,
                    y: -165,
                    scale: 0.84,
                    transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                  }}
                  transition={{
                    duration: isDraggingThis ? 0.08 : 0.28,
                    delay: isInitialDealReveal ? idx * 0.032 : 0,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{
                    zIndex: isDraggingThis ? 60 : idx + 1,
                  }}
                  className="absolute bottom-0"
                >
                  <div
                    onPointerDown={(e) => handlePointerDown(e, card, idx)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onDoubleClick={() => {
                      if (suppressClickRef.current) return;
                      onDoubleClickCard(card.id);
                    }}
                    style={{
                      transform: `translate3d(${dragX}px, ${liftY + archY + dragY}px, 0) rotate(${rot}deg) ${
                        isDraggingThis && drag.mode !== 'pending' ? 'scale(1.06)' : ''
                      }`,
                      touchAction: 'none',
                    }}
                    className="transition-transform duration-150 ease-out will-change-transform"
                  >
                    <PlayingCard
                      card={card}
                      size="hand"
                      selected={isSelected}
                      hinted={isHinted && !isSelected}
                      mustPlay={isMustPlay}
                      interactive
                    />
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
