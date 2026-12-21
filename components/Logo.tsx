/** The site mark: the timetable (white) runs straight, the real train
 * (emerald) steps down — planned vs actual. Kept in step with app/icon.svg,
 * which is the same drawing for the browser tab. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="14" fill="#0f2a55" />
      <path d="M13 22H51" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path
        d="M13 36H28L36 45H51"
        fill="none"
        stroke="#34d399"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** "CommuteScore" as one word, the score half in the mark's emerald so the
 * two parts still read apart. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display font-bold tracking-[-0.02em] text-slate-900 ${className}`}>
      Commute<span className="text-emerald-600">Score</span>
    </span>
  );
}
