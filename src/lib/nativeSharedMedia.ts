/**
 * A video or photo shared into the store app from another app's share sheet
 * — CapCut, Edits, the gallery, Files — picked up by the app's own native
 * plugin "SharedMedia" (mobile/android/.../SharedMediaPlugin.java,
 * mobile/ios/App/App/SharedMediaPlugin.swift) and turned back into a File
 * here, so the Clips composer can open with it. Does nothing outside the
 * native app shell, same as nativeRecentMedia.ts.
 */

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: Record<string, unknown>;
  registerPlugin?: (name: string) => unknown;
};

export type SharedMediaInfo = { pending: boolean; name?: string; mimeType?: string; size?: number };

type SharedMediaPlugin = {
  getPending(): Promise<SharedMediaInfo>;
  read(options: { offset: number; length: number }): Promise<{ data: string; bytesRead: number }>;
  clear(): Promise<void>;
  addListener(event: "sharedMedia", cb: (info: SharedMediaInfo) => void): Promise<{ remove: () => void }>;
};

function plugin(): SharedMediaPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const p = cap.Plugins?.SharedMedia ?? cap.registerPlugin?.("SharedMedia");
  return (p as SharedMediaPlugin | undefined) ?? null;
}

/** Fired on window when something is shared in while the Clips tab is already open. */
export const SHARED_MEDIA_EVENT = "b2b:shared-media";

/** Drops a pending share without reading it. */
export async function clearSharedMedia(): Promise<void> {
  await plugin()?.clear().catch(() => {});
}

const ATTEMPT_KEY = "b2b-shared-media-attempt";

/**
 * True the first time a given pending share is seen in this app session;
 * false if it was already tried — e.g. opening it crashed the page and the
 * app reloaded, so the same share is still waiting. Stops a reload loop.
 */
export function markSharedMediaAttempt(info: SharedMediaInfo): boolean {
  const key = `${info.name ?? ""}:${info.size ?? 0}`;
  try {
    if (sessionStorage.getItem(ATTEMPT_KEY) === key) return false;
    sessionStorage.setItem(ATTEMPT_KEY, key);
  } catch {
    // no sessionStorage — just carry on
  }
  return true;
}

export async function getPendingSharedMedia(): Promise<SharedMediaInfo | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const info = await p.getPending();
    return info.pending ? info : null;
  } catch {
    return null;
  }
}

/** Calls back whenever a new share arrives while the app is running. */
export function onSharedMedia(cb: (info: SharedMediaInfo) => void): () => void {
  const p = plugin();
  if (!p) return () => {};
  let handle: { remove: () => void } | null = null;
  let cancelled = false;
  // In the store app the native bridge's addListener returns the handle
  // itself, not a promise (only @capacitor/core's wrapper returns one), so
  // never call .then on it directly — that threw on every page load.
  let added: ReturnType<SharedMediaPlugin["addListener"]>;
  try {
    added = Promise.resolve(
      p.addListener("sharedMedia", (info) => {
        if (info?.pending) cb(info);
      })
    );
  } catch {
    return () => {};
  }
  added
    .then((h) => {
      if (cancelled) h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    handle?.remove();
  };
}

const CHUNK = 2 * 1024 * 1024;

function normaliseType(info: SharedMediaInfo): string {
  const type = (info.mimeType ?? "").toLowerCase();
  const ext = (info.name ?? "").split(".").pop()?.toLowerCase() ?? "";
  if (type.startsWith("image/")) return type;
  if (type === "video/mp4" || type === "video/quicktime" || type === "video/webm") return type;
  // e.g. video/x-m4v, or a generic type — the server takes MP4/MOV.
  return ext === "mov" ? "video/quicktime" : "video/mp4";
}

/** Reads the pending shared file across the bridge in chunks, then clears it. */
export async function readSharedMedia(
  info: SharedMediaInfo,
  onProgress?: (fraction: number) => void
): Promise<File | null> {
  const p = plugin();
  if (!p || !info.size) return null;
  const parts: Uint8Array[] = [];
  let offset = 0;
  try {
    while (offset < info.size) {
      const { data, bytesRead } = await p.read({ offset, length: CHUNK });
      if (!bytesRead) break;
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      parts.push(bytes);
      offset += bytesRead;
      onProgress?.(Math.min(1, offset / info.size));
    }
  } finally {
    // Cleared whatever happens, so a share that fails can't keep coming back.
    await p.clear().catch(() => {});
  }
  return new File(parts as BlobPart[], info.name ?? "shared", { type: normaliseType(info) });
}
