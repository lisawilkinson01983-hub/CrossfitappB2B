"use client";

import { useEffect } from "react";

/**
 * Last-resort error screen (replaces Next's bare "Application error" text).
 * A stale build (see StaleBuildRecovery) is fixed by reloading, so that's
 * tried once automatically; otherwise a reload button is offered.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    const stale = /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed/i.test(
      `${error?.name} ${error?.message}`
    );
    const key = "b2b-global-error-reload-at";
    const last = Number(sessionStorage.getItem(key) ?? 0);
    if (stale && Date.now() - last > 30_000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#e9e6df", color: "#232223", fontFamily: "system-ui, sans-serif" }}>
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
            padding: 24,
            textAlign: "center",
          }}
        >
          <p style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Something went wrong</p>
          <p style={{ fontSize: 15, margin: 0, opacity: 0.7 }}>Reloading usually fixes it.</p>
          <p style={{ fontSize: 12, margin: 0, opacity: 0.5, maxWidth: 420, wordBreak: "break-word" }}>
            {error?.name}: {error?.message}
            {error?.digest ? ` (${error.digest})` : ""}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: "#b8842a",
              color: "#fff",
              border: 0,
              borderRadius: 999,
              padding: "12px 28px",
              fontSize: 15,
              fontWeight: 600,
            }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
