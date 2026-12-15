"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useDoubleTap } from "@/lib/useDoubleTap";
import { DoubleTapHeart } from "@/components/DoubleTapHeart";

/**
 * An inline, muted-autoplay video for the feed — starts playing itself
 * (silently) once it's at least 60% visible, and pauses the instant it
 * isn't, the same convention Instagram/TikTok trained everyone on. No
 * native player chrome (no scrubber, timestamp, or fullscreen button) —
 * just a small mute toggle, since autoplaying video has to start muted
 * everywhere regardless of platform, and a single tap on the clip itself
 * pauses/resumes it like any reels-style feed, while a double-tap likes
 * the post instead (see useDoubleTap for how the two are told apart).
 *
 * Respects prefers-reduced-motion: nothing here autoplays for someone who's
 * asked for less motion — it sits on its poster frame with a plain
 * tap-to-play button instead, the same as a native `<video controls>`
 * this replaces would have.
 */
export function AutoplayVideo({
  src,
  poster,
  className = "",
  onDoubleTap,
}: {
  src: string;
  poster?: string | null;
  className?: string;
  onDoubleTap?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Set the moment someone taps the clip to pause it — the observer below
  // leaves it alone (rather than resuming autoplay out from under them)
  // until it next leaves and re-enters view, which is when a feed
  // naturally "forgets" that and starts fresh.
  const userPausedRef = useRef(false);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showHeart, setShowHeart] = useState(false);
  const heartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (heartTimer.current) clearTimeout(heartTimer.current);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const el = wrapRef.current;
    const video = videoRef.current;
    if (!el || !video) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            if (!userPausedRef.current) video.play().catch(() => {});
          } else {
            video.pause();
            userPausedRef.current = false;
          }
        }
      },
      { threshold: [0, 0.6] }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  function toggleMute(e: MouseEvent) {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }

  function handleTap() {
    const video = videoRef.current;
    if (!video) return;
    if (reducedMotion) {
      // Here, tapping is the only way a clip ever plays at all.
      video.muted = false;
      setMuted(false);
      video.play().catch(() => {});
      return;
    }
    if (video.paused) {
      userPausedRef.current = false;
      video.play().catch(() => {});
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  }

  function handleDoubleTap() {
    onDoubleTap?.();
    setShowHeart(false);
    requestAnimationFrame(() => {
      setShowHeart(true);
      if (heartTimer.current) clearTimeout(heartTimer.current);
      heartTimer.current = setTimeout(() => setShowHeart(false), 700);
    });
  }

  const handleClick = useDoubleTap(handleDoubleTap, handleTap);

  return (
    <div ref={wrapRef} className={`relative bg-black ${className}`} onClick={onDoubleTap ? handleClick : handleTap}>
      <video
        ref={videoRef}
        src={src}
        poster={poster ?? undefined}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        className="block w-full"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <DoubleTapHeart show={showHeart} />
      {!playing && (
        <div className={`pointer-events-none absolute inset-0 flex items-center justify-center ${reducedMotion ? "bg-black/20" : "bg-black/10"}`}>
          <span className={`flex items-center justify-center rounded-full bg-black/50 text-white ${reducedMotion ? "h-14 w-14" : "h-12 w-12"}`}>
            <svg viewBox="0 0 24 24" fill="currentColor" className={reducedMotion ? "ml-1 h-6 w-6" : "ml-0.5 h-5 w-5"}>
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </div>
      )}
      {!reducedMotion && (
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
          className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/65"
        >
          {muted ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M23 9l-6 6M17 9l6 6" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.5 8.5a5 5 0 010 7" />
              <path d="M18.5 5.5a9 9 0 010 13" />
            </svg>
          )}
        </button>
      )}
    </div>
  );
}
