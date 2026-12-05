import React from "react";

export const Logo: React.FC<{ className?: string }> = ({
  className = "w-8 h-8",
}) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="阿诺 AI 工具箱"
  >
    <defs>
      <linearGradient id="anuoGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#4F46E5" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#anuoGrad)" />
    <rect
      x="4"
      y="4"
      width="56"
      height="56"
      rx="13"
      stroke="white"
      strokeOpacity="0.22"
      strokeWidth="1.5"
    />
    <path
      d="M32 14L48 48H41L32 27.5L23 48H16L32 14Z"
      fill="white"
    />
    <rect x="26.5" y="37.5" width="11" height="4.5" rx="2.25" fill="#38BDF8" />
    <path
      d="M46 16.5L47.2 19.3L50 20.5L47.2 21.7L46 24.5L44.8 21.7L42 20.5L44.8 19.3L46 16.5Z"
      fill="#A5F3FC"
    />
  </svg>
);
