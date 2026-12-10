import { AnimatePresence, motion } from 'framer-motion';
import { Flame, Sparkles, Trophy, Zap } from 'lucide-react';
import React from 'react';
import type { BannerKind, GameBanner } from '../../engine/types';

interface SpecialBannerProps {
  banner: GameBanner | null;
}

const BANNER_STYLES: Record<
  BannerKind,
  { bg: string; border: string; icon: React.ReactNode }
> = {
  CHOP: {
    bg: 'from-red-700/95 via-amber-700/95 to-red-800/95',
    border: 'border-amber-300',
    icon: <Zap className="h-6 w-6 text-amber-300 fill-current" />,
  },
  DOUBLE_CHOP: {
    bg: 'from-red-800/95 via-orange-600/95 to-amber-600/95',
    border: 'border-yellow-200',
    icon: <Flame className="h-6 w-6 text-yellow-200 fill-current" />,
  },
  TOI_TRANG: {
    bg: 'from-amber-500/95 via-yellow-400/95 to-amber-600/95 text-amber-950',
    border: 'border-white',
    icon: <Trophy className="h-6 w-6 text-amber-950" />,
  },
  CONG: {
    bg: 'from-rose-900/95 via-red-800/95 to-rose-950/95',
    border: 'border-rose-300',
    icon: <Flame className="h-6 w-6 text-rose-200" />,
  },
  FOUR_OF_A_KIND: {
    bg: 'from-emerald-800/95 via-teal-700/95 to-emerald-900/95',
    border: 'border-amber-300',
    icon: <Sparkles className="h-6 w-6 text-amber-300" />,
  },
  THREE_CONSECUTIVE_PAIRS: {
    bg: 'from-emerald-800/95 via-emerald-700/95 to-teal-900/95',
    border: 'border-amber-300/80',
    icon: <Sparkles className="h-6 w-6 text-amber-300" />,
  },
  FOUR_CONSECUTIVE_PAIRS: {
    bg: 'from-amber-700/95 via-red-700/95 to-amber-800/95',
    border: 'border-amber-200',
    icon: <Zap className="h-6 w-6 text-amber-200 fill-current" />,
  },
};

export function SpecialBanner({ banner }: SpecialBannerProps): React.ReactElement {
  return (
    <AnimatePresence>
      {banner && (
        <motion.div
          key={banner.id}
          initial={{ opacity: 0, scale: 0.72, y: -24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, y: -16 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4"
        >
          <div
            className={`flex items-center gap-3 rounded-2xl border-2 bg-gradient-to-r px-5 py-3 shadow-[0_18px_45px_rgba(0,0,0,0.65)] backdrop-blur-md ${
              BANNER_STYLES[banner.kind].bg
            } ${BANNER_STYLES[banner.kind].border}`}
          >
            {BANNER_STYLES[banner.kind].icon}
            <div className="text-left">
              <div
                className={`font-display text-lg font-extrabold tracking-wide uppercase sm:text-xl ${
                  banner.kind === 'TOI_TRANG' ? 'text-amber-950' : 'text-white'
                }`}
              >
                {banner.title}
              </div>
              <div
                className={`text-xs font-semibold sm:text-sm ${
                  banner.kind === 'TOI_TRANG'
                    ? 'text-amber-950/85'
                    : 'text-amber-100'
                }`}
              >
                {banner.subtitle}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
