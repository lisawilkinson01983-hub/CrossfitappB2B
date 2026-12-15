"use client";

import { useCallback, useRef } from "react";

/**
 * Tells a double tap apart from a single one on the same element — a real
 * double-tap always fires two click events first, so a single tap can't
 * commit to `onSingleTap` until `delay`ms have passed with no second tap.
 */
export function useDoubleTap(onDoubleTap: () => void, onSingleTap?: () => void, delay = 280) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  return useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      onDoubleTap();
      return;
    }
    if (!onSingleTap) {
      timer.current = setTimeout(() => {
        timer.current = null;
      }, delay);
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      onSingleTap();
    }, delay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onDoubleTap, onSingleTap, delay]);
}
