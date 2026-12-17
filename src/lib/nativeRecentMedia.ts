/**
 * Shows actual recent photos inline, right in our own "Add to story" screen
 * — not just a shortcut into the OS's own picker (see nativeCamera.ts),
 * genuinely rendering thumbnails the way Instagram's own composer does.
 * Backed by a custom native plugin (mobile/ios/App/App/RecentMediaPlugin.swift,
 * mobile/android/.../RecentMediaPlugin.java) written for this specifically —
 * there's no off-the-shelf Capacitor plugin that reads the photo library and
 * hands back thumbnails, so this one exists only in this app's own native
 * shell, under the plugin name "RecentMedia". Same isNativePlatform()-gated
 * pattern as nativeCamera.ts/NativePush.tsx: does nothing outside the native
 * app shell.
 *
 * Photos only, same limitation as nativeCamera.ts — picking an existing
 * video still goes through the plain file input everywhere.
 */

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: Record<string, unknown>;
  registerPlugin?: (name: string) => unknown;
};

export type RecentMediaItem = { id: string; thumbnailDataUrl: string };

type RecentMediaPlugin = {
  list(options: { limit: number }): Promise<{ items: RecentMediaItem[]; authorized: boolean }>;
  // A native file path, not a data: URL — a full-resolution photo's bytes
  // are too large to hand back reliably as a plain string over the plugin
  // bridge, so the native side writes it to a temp file instead (see
  // RecentMediaPlugin.swift / .java) and this is turned into a fetchable
  // URL below via Capacitor.convertFileSrc.
  getOriginal(options: { id: string }): Promise<{ path: string; mimeType: string }>;
};

function recentMediaPlugin(): RecentMediaPlugin | null {
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.RecentMedia ?? cap.registerPlugin?.("RecentMedia");
  return (plugin as RecentMediaPlugin | undefined) ?? null;
}

/**
 * Up to `limit` of the device's most recent photos, newest first, as ready-
 * to-render thumbnail data URLs. Empty (not an error) if the plugin isn't
 * there, the person hasn't granted photo access, or they declined the
 * permission prompt this triggers on first call — the caller just shows no
 * grid in any of those cases, same as if this function didn't exist.
 */
export async function listRecentPhotos(limit = 30): Promise<RecentMediaItem[]> {
  const plugin = recentMediaPlugin();
  if (!plugin) return [];
  try {
    const { items, authorized } = await plugin.list({ limit });
    return authorized ? items : [];
  } catch {
    return [];
  }
}

/** Fetches one previously-listed photo at full quality and returns it as a File, ready to hand to the story editor — null if it couldn't be read (deleted since the list was fetched, etc). */
export async function getRecentPhotoFile(id: string): Promise<File | null> {
  const plugin = recentMediaPlugin();
  if (!plugin) return null;
  try {
    const { path, mimeType } = await plugin.getOriginal({ id });
    const cap = (window as unknown as { Capacitor?: { convertFileSrc?: (path: string) => string } }).Capacitor;
    const src = cap?.convertFileSrc ? cap.convertFileSrc(path) : path;
    const res = await fetch(src);
    const blob = await res.blob();
    const ext = mimeType.split("/")[1] ?? "jpg";
    return new File([blob], `story.${ext}`, { type: mimeType || blob.type });
  } catch {
    return null;
  }
}
