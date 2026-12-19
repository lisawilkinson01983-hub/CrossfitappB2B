"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  SHARED_MEDIA_EVENT,
  clearSharedMedia,
  getPendingSharedMedia,
  markSharedMediaAttempt,
  onSharedMedia,
  type SharedMediaInfo,
} from "@/lib/nativeSharedMedia";

/**
 * In the store app: when a video/photo is shared in from another app (see
 * src/lib/nativeSharedMedia.ts), go to Clips, where the composer opens with
 * it. Renders nothing; does nothing on the website.
 */
export function NativeShareReceiver() {
  const pathname = usePathname();

  useEffect(() => {
    function open(info: SharedMediaInfo) {
      // Already tried this exact share (opening it failed and the page
      // reloaded) — drop it rather than loop.
      if (!markSharedMediaAttempt(info)) {
        void clearSharedMedia();
        return;
      }
      if (window.location.pathname === "/clips") {
        window.dispatchEvent(new Event(SHARED_MEDIA_EVENT));
      } else {
        // A full page load, not router.push: the app may have had this page
        // open since before the last deploy, and a client-side navigation
        // would then ask for code the server no longer has.
        window.location.assign("/clips?shared=1");
      }
    }
    // Skip auth pages — the share stays pending until they're signed in.
    if (pathname?.startsWith("/login") || pathname?.startsWith("/signup")) return;
    getPendingSharedMedia().then((info) => {
      if (info) open(info);
    });
    return onSharedMedia((info) => open(info));
  }, [pathname]);

  return null;
}
