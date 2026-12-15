"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useDoubleTap } from "@/lib/useDoubleTap";
import { DoubleTapHeart } from "@/components/DoubleTapHeart";

/** An <Image> that opens full-screen on tap, for feed post photos. Double-tap likes the post instead, Instagram-style. */
export function ExpandableImage({
  src,
  alt,
  className,
  onDoubleTap,
}: {
  src: string;
  alt: string;
  className?: string;
  onDoubleTap?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [showHeart, setShowHeart] = useState(false);
  const heartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => () => {
    if (heartTimer.current) clearTimeout(heartTimer.current);
  }, []);

  function handleDoubleTap() {
    onDoubleTap?.();
    setShowHeart(false);
    // Force a restart even if double-tapped again before the animation ends.
    requestAnimationFrame(() => {
      setShowHeart(true);
      if (heartTimer.current) clearTimeout(heartTimer.current);
      heartTimer.current = setTimeout(() => setShowHeart(false), 700);
    });
  }

  const handleClick = useDoubleTap(handleDoubleTap, () => setOpen(true));

  return (
    <>
      <button
        type="button"
        onClick={onDoubleTap ? handleClick : () => setOpen(true)}
        aria-label="View photo"
        className="relative block w-full cursor-pointer"
      >
        <Image src={src} alt={alt} width={500} height={500} className={className} />
        <DoubleTapHeart show={showHeart} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4"
          onClick={() => setOpen(false)}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20"
          >
            ×
          </button>
          <div className="relative h-full w-full">
            <Image src={src} alt={alt} fill sizes="100vw" className="object-contain" />
          </div>
        </div>
      )}
    </>
  );
}
