import React from 'react';
import { AVATARS } from './avatarData';

export function AvatarIcon({
  id,
  size = 40,
  className = '',
}: {
  id: string;
  size?: number;
  className?: string;
}): React.ReactElement {
  const def = AVATARS.find((a) => a.id === id) ?? AVATARS[0];
  const gradId = `av-grad-${def.id}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`shrink-0 rounded-full ${className}`}
      aria-label={def.label}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={def.bgFrom} />
          <stop offset="100%" stopColor={def.bgTo} />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={`url(#${gradId})`} stroke={def.accent} strokeWidth="2.5" />
      <circle cx="32" cy="32" r="25" stroke={def.accent} strokeOpacity="0.25" strokeWidth="1" />

      {def.id === 'dragon' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 40c0-10 6-18 14-18s14 8 14 18" fill={def.accent} fillOpacity="0.16" />
          <path d="M22 23l-4-7 7 3M42 23l4-7-7 3" />
          <circle cx="26" cy="32" r="2" fill={def.accent} />
          <circle cx="38" cy="32" r="2" fill={def.accent} />
          <path d="M26 40c2 2 10 2 12 0M32 22v-5" />
        </g>
      )}

      {def.id === 'phoenix' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M32 16l4 7 9-3-5 8c3 5 1 12-8 16-9-4-11-11-8-16l-5-8 9 3 4-7z" fill={def.accent} fillOpacity="0.18" />
          <circle cx="28" cy="30" r="1.7" fill={def.accent} />
          <circle cx="36" cy="30" r="1.7" fill={def.accent} />
          <path d="M30 35l2 3 2-3" />
        </g>
      )}

      {def.id === 'tiger' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="21" cy="21" r="4" fill={def.accent} fillOpacity="0.2" />
          <circle cx="43" cy="21" r="4" fill={def.accent} fillOpacity="0.2" />
          <circle cx="32" cy="34" r="13" fill={def.accent} fillOpacity="0.14" />
          <path d="M28 24h8M32 21v6M25 32h2M37 32h2M28 39c2 2 6 2 8 0" />
        </g>
      )}

      {def.id === 'carp' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 34c4-9 18-11 24-3 3 4 3 8 0 11-6 6-20 4-24-8z" fill={def.accent} fillOpacity="0.18" />
          <path d="M44 33l7-6v14l-7-6" fill={def.accent} fillOpacity="0.25" />
          <circle cx="25" cy="32" r="1.8" fill={def.accent} />
          <path d="M29 24l4-5 3 5" />
        </g>
      )}

      {def.id === 'cat' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 27l2-9 7 5h6l7-5 2 9c2 4 1 14-12 16-13-2-14-12-12-16z" fill={def.accent} fillOpacity="0.18" />
          <circle cx="27" cy="32" r="1.8" fill={def.accent} />
          <circle cx="37" cy="32" r="1.8" fill={def.accent} />
          <path d="M16 33h5M43 33h5M29 37l3 2 3-2" />
        </g>
      )}

      {def.id === 'crane' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 42c4-12 8-22 14-24 3 4 4 8 0 12 6 0 10 4 10 10-8 4-16 4-24 2z" fill={def.accent} fillOpacity="0.18" />
          <path d="M37 19l9-2-6 5" />
          <circle cx="34" cy="21" r="1.5" fill={def.accent} />
        </g>
      )}

      {def.id === 'lotus' && (
        <g stroke={def.accent} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M32 18c5 7 5 15 0 22-5-7-5-15 0-22z" fill={def.accent} fillOpacity="0.24" />
          <path d="M32 40c-9-2-14-9-12-17 6 2 10 7 12 17z" fill={def.accent} fillOpacity="0.14" />
          <path d="M32 40c9-2 14-9 12-17-6 2-10 7-12 17z" fill={def.accent} fillOpacity="0.14" />
          <path d="M21 44h22" />
        </g>
      )}

      {def.id === 'knight' && (
        <g stroke={def.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 24h20v10c0 7-5 11-10 13-5-2-10-6-10-13V24z" fill={def.accent} fillOpacity="0.16" />
          <path d="M22 24l4-7h12l4 7M26 30h12M32 30v12" />
        </g>
      )}
    </svg>
  );
}
