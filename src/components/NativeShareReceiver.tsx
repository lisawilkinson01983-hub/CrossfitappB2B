"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SHARED_MEDIA_EVENT, getPendingSharedMedia, onSharedMedia } from "@/lib/nativeSharedMedia";

/**
 * In the store app: when a video/photo is shared in from another app (see
 * src/lib/nativeSharedMedia.ts), go to Clips, where the composer opens with
 * it. Renders nothing; does nothing on the website.
 */
export function NativeShareReceiver() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    function open() {
      if (window.location.pathname === "/clips") {
        window.dispatchEvent(new Event(SHARED_MEDIA_EVENT));
      } else {
        router.push("/clips?shared=1");
      }
    }
    // Skip auth pages — the share stays pending until they're signed in.
    if (pathname?.startsWith("/login") || pathname?.startsWith("/signup")) return;
    getPendingSharedMedia().then((info) => {
      if (info) open();
    });
    return onSharedMedia(() => open());
  }, [router, pathname]);

  return null;
}
