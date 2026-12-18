/**
 * Picks an existing photo straight from the device's photo library — no OS
 * action sheet in between offering "Take Photo" / "Photo Library" / "Choose
 * File" first, since Capacitor's Camera plugin can be told which one to go
 * straight to (`source: "PHOTOS"`). Only works in the native app shell
 * (mobile/, which has @capacitor/camera installed and injects
 * window.Capacitor) — does nothing in a plain browser or home-screen web
 * app, same as NativePush's own isNativePlatform() check.
 *
 * Photo only: the Camera plugin has no "pick an existing video" mode, so
 * picking a video still goes through the plain <input type="file"> and its
 * OS action sheet everywhere, native app included (see StoriesBar's own
 * fallback for that).
 */

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: Record<string, unknown>;
  registerPlugin?: (name: string) => unknown;
};

type CameraPhoto = { dataUrl?: string; format?: string };
type CameraPlugin = {
  getPhoto(options: { resultType: string; source: string; quality?: number }): Promise<CameraPhoto>;
};

function cameraPlugin(): CameraPlugin | null {
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const camera = cap.Plugins?.Camera ?? cap.registerPlugin?.("Camera");
  return (camera as CameraPlugin | undefined) ?? null;
}

/** Whether the native photo-library picker (see pickPhotoFromNativeLibrary) is actually available right now. */
export function nativeCameraAvailable(): boolean {
  return cameraPlugin() !== null;
}

/**
 * Opens the native photo library directly and returns the picked photo.
 * Distinguishes a deliberate cancel (the plugin rejects with exactly "User
 * cancelled photos app" — same message on iOS and Android) from a genuine
 * failure: the caller should stay quiet on a cancel (no second picker, no
 * error — the person backed out on purpose) but surface anything else,
 * rather than treating every failure as a silent cancel the way this used
 * to, which made a real bug here indistinguishable from "they changed
 * their mind".
 */
export async function pickPhotoFromNativeLibrary(): Promise<{ file: File } | { cancelled: true } | { error: string }> {
  const camera = cameraPlugin();
  if (!camera) return { error: "Native photo access isn't available here" };

  let photo: CameraPhoto;
  try {
    // "dataUrl", not "uri" — a "uri" result's webPath points at Capacitor's
    // own default "localhost" host, which doesn't match this app's real
    // origin (it loads box2box.social, a remote server.url, not bundled
    // local files) and fails to fetch for exactly that reason. A data: URL
    // has no host to mismatch, and the thumbnail/original photo paths
    // elsewhere in this app already rely on the same trick successfully.
    photo = await camera.getPhoto({ resultType: "dataUrl", source: "PHOTOS", quality: 90 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("cancel")) return { cancelled: true };
    return { error: message };
  }
  if (!photo.dataUrl) return { error: "No photo data returned" };

  try {
    const res = await fetch(photo.dataUrl);
    const blob = await res.blob();
    const format = photo.format ?? "jpeg";
    return { file: new File([blob], `story.${format}`, { type: blob.type || `image/${format}` }) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not read that photo" };
  }
}
