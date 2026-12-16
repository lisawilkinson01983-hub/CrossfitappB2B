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

type CameraPhoto = { webPath?: string; format?: string };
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

/** Opens the native photo library directly and returns the picked photo as a File — null if the user cancelled, or the plugin isn't actually there despite isNativePlatform() saying so. */
export async function pickPhotoFromNativeLibrary(): Promise<File | null> {
  const camera = cameraPlugin();
  if (!camera) return null;

  let photo: CameraPhoto;
  try {
    photo = await camera.getPhoto({ resultType: "uri", source: "PHOTOS", quality: 90 });
  } catch {
    // Cancelled, or permission denied — either way, nothing to hand back,
    // and the caller should NOT fall through to a second picker on top of
    // one the person just dismissed on purpose.
    return null;
  }
  if (!photo.webPath) return null;

  const res = await fetch(photo.webPath);
  const blob = await res.blob();
  const format = photo.format ?? "jpeg";
  return new File([blob], `story.${format}`, { type: blob.type || `image/${format}` });
}
