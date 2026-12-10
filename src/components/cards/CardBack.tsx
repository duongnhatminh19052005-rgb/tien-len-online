import React from 'react';

interface CardBackProps {
  className?: string;
}

export function CardBack({ className = '' }: CardBackProps): React.ReactElement {
  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-amber-300/45 bg-[#092b20] shadow-md select-none ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 80 112"
        className="h-full w-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="cb-bg" x1="0" y1="0" x2="80" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#124b38" />
            <stop offset="100%" stopColor="#072219" />
          </linearGradient>
          <pattern id="cb-lattice" width="12" height="12" patternUnits="userSpaceOnUse">
            <path
              d="M6 0L12 6L6 12L0 6Z"
              fill="none"
              stroke="#d4af37"
              strokeOpacity="0.28"
              strokeWidth="0.9"
            />
            <circle cx="6" cy="6" r="1" fill="#f5d061" fillOpacity="0.32" />
          </pattern>
        </defs>
        <rect width="80" height="112" rx="6" fill="url(#cb-bg)" />
        <rect
          x="5"
          y="5"
          width="70"
          height="102"
          rx="4"
          fill="url(#cb-lattice)"
          stroke="#d4af37"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <circle
          cx="40"
          cy="56"
          r="13"
          fill="#0a2d22"
          stroke="#f5d061"
          strokeOpacity="0.65"
          strokeWidth="1.2"
        />
        <path
          d="M40 46l5 10-5 10-5-10z"
          fill="#f5d061"
          fillOpacity="0.7"
        />
      </svg>
    </div>
  );
}
