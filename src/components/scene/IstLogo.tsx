"use client";

import React, { useId } from "react";

interface IstLogoProps {
  size?: number;
  className?: string;
}

/**
 * Architectural IST monogram: crisp geometric crescent moon in warm ivory
 * embracing a copper-amber poker spade.
 */
export default function IstLogo({ size = 34, className = "shrink-0" }: IstLogoProps) {
  const rawId = useId();
  const maskId = `ist-crescent-${rawId.replace(/:/g, "")}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-label="IST"
      className={className}
    >
      <defs>
        <mask id={maskId}>
          <rect width="40" height="40" fill="white" />
          <circle cx="24.5" cy="18" r="10.2" fill="black" />
        </mask>
      </defs>

      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="7"
        fill="#151b23"
        stroke="#d4943a"
        strokeOpacity="0.48"
        strokeWidth="1.1"
      />

      {/* Crisp geometric crescent moon */}
      <circle cx="19" cy="20" r="12" fill="#ece7dd" mask={`url(#${maskId})`} />

      {/* Copper-amber poker spade nestled inside the crescent */}
      <g transform="translate(20 11.5) scale(0.68)">
        <path
          d="M12 2C12 2 4.5 9.2 4.5 14.2a4.1 4.1 0 0 0 6.7 3.1L10.2 22h3.6l-1-4.7a4.1 4.1 0 0 0 6.7-3.1C19.5 9.2 12 2 12 2z"
          fill="#d4943a"
        />
      </g>
    </svg>
  );
}
