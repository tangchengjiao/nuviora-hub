import React from "react";

export const Logo: React.FC<{ className?: string }> = ({
  className = "w-8 h-8",
}) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="诺维 AI · Nuviora Hub"
  >
    <defs>
      <linearGradient id="nhBg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0F172A" />
        <stop offset="52%" stopColor="#1D4ED8" />
        <stop offset="100%" stopColor="#4F46E5" />
      </linearGradient>
      <linearGradient id="nhRibbon" x1="20" y1="16" x2="45" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="100%" stopColor="#38BDF8" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#nhBg)" />
    <rect
      x="4"
      y="4"
      width="56"
      height="56"
      rx="13"
      stroke="white"
      strokeOpacity="0.24"
      strokeWidth="1.4"
    />
    <rect x="15.5" y="16.5" width="7" height="31" rx="2.5" fill="white" />
    <rect x="41.5" y="16.5" width="7" height="31" rx="2.5" fill="#E0F2FE" />
    <path d="M18.8 16.5H24.6L45.2 47.5H39.4L18.8 16.5Z" fill="url(#nhRibbon)" />
    <path
      d="M50 11L51.3 14L54.3 15.3L51.3 16.6L50 19.6L48.7 16.6L45.7 15.3L48.7 14L50 11Z"
      fill="#7DD3FC"
    />
  </svg>
);
