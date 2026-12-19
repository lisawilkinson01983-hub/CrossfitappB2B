"use client";

import { useEffect } from "react";

const RELOAD_KEY = "b2b-chunk-reload-at";

function isChunkLoadError(reason: unknown): boolean {
  const err = reason as { name?: string; message?: string } | null;
  const text = `${err?.name ?? ""} ${err?.message ?? ""}`;
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    text
  );
}

/**
 * The store app keeps a page open for days. After a deploy, its next
 * client-side navigation asks for JS chunks the new build no longer has,
 * and Next shows "Application error: a client-side exception has
 * occurred". When that happens, reload the page once so it picks up the
 * current build (guarded so a genuinely broken chunk can't loop).
 */
export function StaleBuildRecovery() {
  useEffect(() => {
    function recover(reason: unknown) {
      if (!isChunkLoadError(reason)) return;
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last < 30_000) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      window.location.reload();
    }
    const onError = (e: ErrorEvent) => recover(e.error ?? { message: e.message });
    const onRejection = (e: PromiseRejectionEvent) => recover(e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
