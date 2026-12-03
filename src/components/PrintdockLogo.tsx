import React from 'react';

export function PrintdockLogo({
  size = 36,
  showText = true,
  inverted = false,
  adaptiveDark = false,
}: {
  size?: number;
  showText?: boolean;
  inverted?: boolean;
  adaptiveDark?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="pdGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <rect
          width="40"
          height="40"
          rx="11"
          fill={inverted ? '#FFFFFF' : 'url(#pdGrad)'}
        />
        <path
          d="M13 11.5C13 10.6716 13.6716 10 14.5 10H25.5C26.3284 10 27 10.6716 27 11.5V16H13V11.5Z"
          fill={inverted ? '#2563EB' : '#DBEAFE'}
        />
        <rect
          x="9.5"
          y="15.5"
          width="21"
          height="11.5"
          rx="3"
          fill={inverted ? '#1D4ED8' : '#FFFFFF'}
        />
        <rect
          x="13.5"
          y="22.5"
          width="13"
          height="7.5"
          rx="1.5"
          fill={inverted ? '#EFF6FF' : '#DBEAFE'}
          stroke={inverted ? '#2563EB' : '#1D4ED8'}
          strokeWidth="1.4"
        />
        <circle cx="26.5" cy="19" r="1.3" fill={inverted ? '#FFFFFF' : '#2563EB'} />
      </svg>
      {showText && (
        <span
          className={`font-bold tracking-tight text-xl ${
            inverted
              ? 'text-white'
              : adaptiveDark
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-900'
          }`}
        >
          Print
          <span
            className={
              inverted
                ? 'text-blue-200'
                : adaptiveDark
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-blue-600'
            }
          >
            dock
          </span>
        </span>
      )}
    </span>
  );
}
