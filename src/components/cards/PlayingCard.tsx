import React from 'react';
import { isRedSuit, rankLabel } from '../../engine/deck';
import type { Card, Rank, Suit } from '../../engine/types';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'hand';

interface PlayingCardProps {
  card: Card;
  size?: CardSize;
  selected?: boolean;
  hinted?: boolean;
  mustPlay?: boolean;
  dimmed?: boolean;
  interactive?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<CardSize, string> = {
  xs: 'w-8 h-11 rounded-[5px]',
  sm: 'w-12 h-[68px] sm:w-14 sm:h-20 rounded-lg',
  md: 'w-[58px] h-[84px] sm:w-[70px] sm:h-[100px] rounded-xl',
  lg: 'w-[68px] h-[98px] sm:w-[82px] sm:h-[118px] rounded-xl',
  hand: 'w-[58px] h-[86px] sm:w-[74px] sm:h-[108px] md:w-[84px] md:h-[122px] rounded-xl',
};

export function SuitVector({
  suit,
  className = 'w-3.5 h-3.5',
}: {
  suit: Suit;
  className?: string;
}): React.ReactElement {
  const red = isRedSuit(suit);
  const fill = red ? '#c9252d' : '#14181f';

  if (suit === 0) {
    // Spade ♠
    return (
      <svg viewBox="0 0 24 24" className={className} fill={fill} aria-hidden="true">
        <path d="M12 2.5C7.8 7.1 4 10.6 4 14.4c0 2.9 2.2 5 4.9 5 1.5 0 2.6-.7 3.1-1.6-.2 1.8-.9 3.2-2.2 4.2h4.4c-1.3-1-2-2.4-2.2-4.2.5.9 1.6 1.6 3.1 1.6 2.7 0 4.9-2.1 4.9-5C20 10.6 16.2 7.1 12 2.5z" />
      </svg>
    );
  }

  if (suit === 1) {
    // Club ♣
    return (
      <svg viewBox="0 0 24 24" className={className} fill={fill} aria-hidden="true">
        <path d="M12 3a4.2 4.2 0 0 0-4.2 4.2c0 1.2.5 2.3 1.4 3.1a4.3 4.3 0 0 0-5.4 4.1A4.3 4.3 0 0 0 8.1 18.7c1.4 0 2.6-.6 3.4-1.6-.2 1.9-.9 3.4-2.2 4.4h5.4c-1.3-1-2-2.5-2.2-4.4.8 1 2 1.6 3.4 1.6a4.3 4.3 0 0 0 4.3-4.3 4.3 4.3 0 0 0-5.4-4.1c.9-.8 1.4-1.9 1.4-3.1A4.2 4.2 0 0 0 12 3z" />
      </svg>
    );
  }

  if (suit === 2) {
    // Diamond ♦
    return (
      <svg viewBox="0 0 24 24" className={className} fill={fill} aria-hidden="true">
        <path d="M12 2.5L20 12l-8 9.5L4 12 12 2.5z" />
      </svg>
    );
  }

  // Heart ♥
  return (
    <svg viewBox="0 0 24 24" className={className} fill={fill} aria-hidden="true">
      <path d="M12 21.2l-1.4-1.3C5.3 15.1 2.5 12.5 2.5 8.8 2.5 5.9 4.8 3.6 7.7 3.6c1.7 0 3.3.8 4.3 2.1 1-1.3 2.6-2.1 4.3-2.1 2.9 0 5.2 2.3 5.2 5.2 0 3.7-2.8 6.3-8.1 11.1L12 21.2z" />
    </svg>
  );
}

function CourtIllustration({
  rank,
  suit,
}: {
  rank: Rank;
  suit: Suit;
}): React.ReactElement {
  const red = isRedSuit(suit);
  const ink = red ? '#b91c1c' : '#182232';
  const gold = '#c89b2b';

  return (
    <svg viewBox="0 0 60 76" className="h-[58%] w-[72%]" aria-hidden="true">
      <rect
        x="4"
        y="4"
        width="52"
        height="68"
        rx="6"
        fill={red ? 'rgba(201,37,45,0.06)' : 'rgba(20,24,31,0.05)'}
        stroke={gold}
        strokeOpacity="0.5"
        strokeWidth="1.2"
      />
      {/* Top Crown / Crest */}
      {rank === 13 && (
        <path
          d="M16 25l4-10 10 6 10-6 4 10H16z"
          fill={gold}
          stroke={ink}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )}
      {rank === 12 && (
        <path
          d="M18 25c2-6 5-9 12-11 7 2 10 5 12 11H18z"
          fill={gold}
          stroke={ink}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )}
      {rank === 11 && (
        <path
          d="M21 25l9-11 9 11H21z"
          fill={gold}
          stroke={ink}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )}

      {/* Royal Bust Silhouette */}
      <circle cx="30" cy="37" r="8" fill={ink} fillOpacity="0.14" stroke={ink} strokeWidth="1.5" />
      <path
        d="M17 59c2-8 7-12 13-12s11 4 13 12"
        fill={ink}
        fillOpacity="0.16"
        stroke={ink}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <text
        x="30"
        y="65"
        textAnchor="middle"
        fontSize="10"
        fontWeight="800"
        fill={gold}
      >
        {rankLabel(rank)}
      </text>
    </svg>
  );
}

export function PlayingCard({
  card,
  size = 'md',
  selected = false,
  hinted = false,
  mustPlay = false,
  dimmed = false,
  interactive = false,
  className = '',
}: PlayingCardProps): React.ReactElement {
  const red = isRedSuit(card.suit);
  const label = rankLabel(card.rank);
  const isTwo = card.rank === 15;
  const isCourt = card.rank >= 11 && card.rank <= 13;
  const isAce = card.rank === 14;
  const isTiny = size === 'xs';

  const textColor = red ? 'text-[#c9252d]' : 'text-[#14181f]';

  const ringClass = selected
    ? 'ring-2 ring-amber-400 shadow-[0_14px_28px_-6px_rgba(245,208,97,0.55)]'
    : hinted
      ? 'ring-2 ring-emerald-400 shadow-[0_10px_22px_-6px_rgba(52,211,153,0.55)]'
      : mustPlay
        ? 'ring-2 ring-amber-300/90'
        : isTwo
          ? 'ring-1 ring-amber-400/60'
          : 'ring-1 ring-[#dfd3bc]';

  return (
    <div
      className={`relative select-none overflow-hidden bg-gradient-to-br from-[#fffdf9] via-[#fbf6ec] to-[#f1e7d5] shadow-[0_6px_16px_-4px_rgba(0,0,0,0.48)] transition-shadow duration-150 ${SIZE_CLASSES[size]} ${ringClass} ${
        interactive ? 'cursor-pointer' : ''
      } ${dimmed ? 'opacity-50 saturate-75' : ''} ${className}`}
      aria-label={`${label} ${card.suit}`}
    >
      {/* Subtle inner sheen */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/45 via-transparent to-black/5" />

      {/* Top-Left Index */}
      <div
        className={`absolute top-1 left-1.5 flex flex-col items-center leading-none font-bold ${textColor}`}
      >
        <span
          className={
            isTiny
              ? 'text-[10px] tracking-tighter'
              : size === 'sm'
                ? 'text-[12px] tracking-tighter'
                : 'text-[14px] sm:text-[16px] tracking-tighter'
          }
        >
          {label}
        </span>
        <SuitVector
          suit={card.suit}
          className={
            isTiny
              ? 'w-2 h-2 mt-0.5'
              : size === 'sm'
                ? 'w-2.5 h-2.5 mt-0.5'
                : 'w-3 h-3 sm:w-3.5 sm:h-3.5 mt-0.5'
          }
        />
      </div>

      {/* Bottom-Right Inverted Index (hidden on xs for clarity) */}
      {!isTiny && (
        <div
          className={`absolute right-1.5 bottom-1 flex rotate-180 flex-col items-center leading-none font-bold ${textColor}`}
        >
          <span
            className={
              size === 'sm'
                ? 'text-[12px] tracking-tighter'
                : 'text-[14px] sm:text-[16px] tracking-tighter'
            }
          >
            {label}
          </span>
          <SuitVector
            suit={card.suit}
            className={
              size === 'sm'
                ? 'w-2.5 h-2.5 mt-0.5'
                : 'w-3 h-3 sm:w-3.5 sm:h-3.5 mt-0.5'
            }
          />
        </div>
      )}

      {/* Center Artwork */}
      <div className="flex h-full w-full items-center justify-center">
        {isTiny ? (
          <SuitVector suit={card.suit} className="w-4 h-4 opacity-90" />
        ) : isCourt ? (
          <CourtIllustration rank={card.rank} suit={card.suit} />
        ) : isAce ? (
          <div className="relative flex items-center justify-center">
            <div className="absolute h-10 w-10 rounded-full border border-amber-500/25 sm:h-12 sm:w-12" />
            <SuitVector
              suit={card.suit}
              className={
                size === 'sm' ? 'w-6 h-6' : 'w-8 h-8 sm:w-10 sm:h-10 drop-shadow-xs'
              }
            />
          </div>
        ) : isTwo ? (
          <div className="flex flex-col items-center gap-0.5">
            <SuitVector
              suit={card.suit}
              className={
                size === 'sm' ? 'w-5 h-5' : 'w-7 h-7 sm:w-9 sm:h-9'
              }
            />
            {size !== 'sm' && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[8px] font-extrabold tracking-wider text-amber-800 uppercase border border-amber-600/30">
                HEO
              </span>
            )}
          </div>
        ) : (
          <SuitVector
            suit={card.suit}
            className={
              size === 'sm'
                ? 'w-5 h-5 opacity-90'
                : 'w-7 h-7 sm:w-8 sm:h-8 opacity-90'
            }
          />
        )}
      </div>

      {/* First-turn 3♠ badge */}
      {mustPlay && !isTiny && (
        <span className="absolute right-1 top-1 rounded bg-amber-500 px-1 py-0.2 text-[8px] font-extrabold text-amber-950 shadow-xs">
          3♠
        </span>
      )}
    </div>
  );
}
