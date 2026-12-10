import React, { useId } from 'react';

interface CardBackProps {
  className?: string;
}

export function CardBack({ className = '' }: CardBackProps): React.ReactElement {
  const uid = useId().replace(/:/g, '');
  const gradId = `cb-bg-${uid}`;
  const patId = `cb-lat-${uid}`;

  return (
    <div
      className={`relative overflow-hidden rounded-lg border shadow-md select-none ${className}`}
      style={{
        backgroundColor: 'var(--card-back-to)',
        borderColor: 'var(--card-back-border)',
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 80 112"
        className="h-full w-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="80" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--card-back-from)" />
            <stop offset="100%" stopColor="var(--card-back-to)" />
          </linearGradient>
          <pattern id={patId} width="12" height="12" patternUnits="userSpaceOnUse">
            <path
              d="M6 0L12 6L6 12L0 6Z"
              fill="none"
              stroke="var(--card-back-accent)"
              strokeOpacity="0.28"
              strokeWidth="0.9"
            />
            <circle cx="6" cy="6" r="1" fill="var(--card-back-accent)" fillOpacity="0.34" />
          </pattern>
        </defs>
        <rect width="80" height="112" rx="6" fill={`url(#${gradId})`} />
        <rect
          x="5"
          y="5"
          width="70"
          height="102"
          rx="4"
          fill={`url(#${patId})`}
          stroke="var(--card-back-accent)"
          strokeOpacity="0.58"
          strokeWidth="1.2"
        />
        <circle
          cx="40"
          cy="56"
          r="13"
          fill="var(--card-back-center)"
          stroke="var(--card-back-accent)"
          strokeOpacity="0.68"
          strokeWidth="1.2"
        />
        <path
          d="M40 46l5 10-5 10-5-10z"
          fill="var(--card-back-accent)"
          fillOpacity="0.72"
        />
      </svg>
    </div>
  );
}
