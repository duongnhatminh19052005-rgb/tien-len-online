import { AnimatePresence, motion } from 'framer-motion';
import React from 'react';
import type { SeatIndex } from '../../engine/types';
import { CardBack } from '../cards/CardBack';

interface DealingOverlayProps {
  active: boolean;
  roundNumber: number;
  mySeat: SeatIndex;
  activeSeats: SeatIndex[];
}

function getTargetVector(
  seatIndex: SeatIndex,
  mySeat: SeatIndex,
): { x: number; y: number; rotate: number } {
  const rel = (seatIndex - mySeat + 4) % 4;
  switch (rel) {
    case 0: // Bottom (Local Player)
      return { x: 0, y: 215, rotate: 0 };
    case 1: // Right Opponent
      return { x: 215, y: 0, rotate: 16 };
    case 2: // Top Opponent
      return { x: 0, y: -180, rotate: -6 };
    case 3: // Left Opponent
    default:
      return { x: -215, y: 0, rotate: -16 };
  }
}

export function DealingOverlay({
  active,
  roundNumber,
  mySeat,
  activeSeats,
}: DealingOverlayProps): React.ReactElement {
  const targets =
    activeSeats.length > 0 ? activeSeats : ([0, 1, 2, 3] as SeatIndex[]);
  const dealCount = 16;

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key={`dealing-${roundNumber}`}
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
          className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center"
          aria-hidden="true"
        >
          {/* Center Stacked Deck */}
          <div className="relative h-20 w-14 sm:h-24 sm:w-[68px]">
            <div className="absolute inset-0 translate-x-1 translate-y-1">
              <CardBack className="h-full w-full opacity-60" />
            </div>
            <div className="absolute inset-0 translate-x-0.5 translate-y-0.5">
              <CardBack className="h-full w-full opacity-85" />
            </div>
            <div className="relative h-full w-full">
              <CardBack className="h-full w-full shadow-2xl" />
            </div>

            {/* Flying Dealt Cards */}
            {Array.from({ length: dealCount }).map((_, idx) => {
              const targetSeat = targets[idx % targets.length];
              const dest = getTargetVector(targetSeat, mySeat);
              return (
                <motion.div
                  key={`deal-card-${roundNumber}-${idx}`}
                  initial={{
                    opacity: 0,
                    x: 0,
                    y: 0,
                    scale: 0.88,
                    rotate: 0,
                  }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    x: dest.x,
                    y: dest.y,
                    scale: 0.72,
                    rotate: dest.rotate,
                  }}
                  transition={{
                    duration: 0.32,
                    delay: idx * 0.04,
                    ease: [0.22, 1, 0.36, 1],
                    times: [0, 0.15, 0.75, 1],
                  }}
                  className="absolute inset-0"
                >
                  <CardBack className="h-full w-full shadow-xl" />
                </motion.div>
              );
            })}
          </div>

          <span className="mt-3 rounded-full border border-amber-300/35 bg-black/55 px-3.5 py-1 text-xs font-bold tracking-wide text-amber-200 shadow-lg backdrop-blur-xs">
            Đang chia bài...
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
