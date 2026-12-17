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
  getOriginal(options: { id: string }): Promise<{ dataUrl: string; mimeType: string }>;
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

/**
 * Fetches one previously-listed photo at (a capped) full quality and returns
 * it as a File, ready to hand to the story editor. Returns the underlying
 * failure reason rather than swallowing it — this path has already broken
 * silently once, so if it does again, whatever the native side rejected
 * with should actually reach the screen (see StoriesBar's pickRecentPhoto)
 * instead of just bouncing back with no explanation.
 */
export async function getRecentPhotoFile(id: string): Promise<{ file: File } | { error: string }> {
  const plugin = recentMediaPlugin();
  if (!plugin) return { error: "Native photo access isn't available here" };
  try {
    const { dataUrl, mimeType } = await plugin.getOriginal({ id });
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const ext = mimeType.split("/")[1] ?? "jpg";
    return { file: new File([blob], `story.${ext}`, { type: mimeType || blob.type }) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Unknown error" };
  }
}
