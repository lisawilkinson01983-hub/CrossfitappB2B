"use client";

/** The big heart that flashes over media on a double-tap-to-like, Instagram-style. */
export function DoubleTapHeart({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className="h-24 w-24 text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] animate-[doubletap-heart_0.7s_ease-out]"
      >
        <path d="M12 21s-7.5-4.6-10-9.3C.4 8 2.3 4 6.2 4c2.1 0 3.8 1.2 4.8 2.9C12 5.2 13.7 4 15.8 4c3.9 0 5.8 4 4.2 7.7C19.5 16.4 12 21 12 21z" />
      </svg>
    </div>
  );
}
