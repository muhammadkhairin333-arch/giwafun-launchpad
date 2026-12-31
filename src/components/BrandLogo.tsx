interface BrandLogoProps {
  readonly size?: number;
}

/**
 * GIWAFUN brand mark: ascending bonding-curve wave breaking upward into an electric spark.
 */
export function BrandLogo({ size = 38 }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="brand-logo-svg"
    >
      <defs>
        <linearGradient id="giwafun-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f2922" />
          <stop offset="55%" stopColor="#091a24" />
          <stop offset="100%" stopColor="#07121b" />
        </linearGradient>
        <linearGradient id="giwafun-curve" x1="12" y1="48" x2="50" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="55%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#22d3ee" />
        </linearGradient>
        <linearGradient id="giwafun-area" x1="32" y1="20" x2="32" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="giwafun-rim" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.35" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#giwafun-bg)" stroke="url(#giwafun-rim)" strokeWidth="2" />

      {/* Subtle bonding-curve glow area */}
      <path
        d="M12 48 C22 48 27 40 33 32 C38 25 43 21 47 18 L47 50 L12 50 Z"
        fill="url(#giwafun-area)"
      />

      {/* Ascending bonding-curve wave */}
      <path
        d="M12 47 C22 47 26.5 40.5 32.5 32.5 C37.5 25.8 41.5 21.5 46.5 18.5"
        stroke="url(#giwafun-curve)"
        strokeWidth="4.6"
        strokeLinecap="round"
      />

      {/* Base node on curve */}
      <circle cx="13" cy="47" r="3" fill="#10b981" />

      {/* Electric 4-point launch spark at breakout peak */}
      <path
        d="M48 9 L50.2 15.8 L57 18 L50.2 20.2 L48 27 L45.8 20.2 L39 18 L45.8 15.8 Z"
        fill="#a7f3d0"
      />
      <circle cx="48" cy="18" r="2.2" fill="#ffffff" />
    </svg>
  );
}
