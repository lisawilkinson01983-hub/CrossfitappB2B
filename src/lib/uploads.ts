import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { MAX_VIDEO_SECONDS, MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "./media";

const ALLOWED_PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Every photo (avatars, gallery, post/event/workout/gym photos, video
// thumbnails) gets capped to this on its long edge before being written to
// disk — plenty for a full-screen view, far more than any of the small
// spots (a 40px avatar, a gallery tile) actually need. Images were
// previously stored exactly as uploaded (up to the full MAX_PHOTO_BYTES cap,
// often a multi-megapixel phone photo), so every one of them — including a
// tiny profile picture — had to be downloaded in full just to render, which
// is what made every image on a page like the profile page slow to appear.
const MAX_PHOTO_DIMENSION = 1600;

/**
 * Resizes/recompresses a photo buffer — falls back to the original bytes if
 * sharp can't process it rather than blocking the upload. Logs either way:
 * this previously failed silently, which made a broken sharp install (e.g.
 * missing its native binary on a given host) indistinguishable from working
 * as intended — every upload just quietly kept its full original size.
 *
 * `square: true` (avatars only) additionally crops to a 1:1 square here,
 * at upload time, rather than leaving it to the CSS `object-cover` the
 * Avatar component displays every photo through. That CSS crop is always
 * anchored dead-center, which can cut off the top of someone's head on a
 * non-square photo; cropping with sharp's "attention" strategy instead
 * picks the square that keeps the most visually salient part of the
 * image (faces, in practice) rather than blindly centering.
 */
async function resizePhoto(bytes: Buffer, ext: string, options: { square?: boolean } = {}): Promise<Buffer> {
  try {
    // .rotate() with no argument applies the orientation already recorded in
    // the photo's EXIF data — without it, a resized photo taken on a phone
    // held sideways/upside-down can come out rotated wrong, since EXIF
    // orientation is otherwise only honored by whatever renders the *original*.
    const pipeline = options.square
      ? sharp(bytes)
          .rotate()
          .resize({
            width: MAX_PHOTO_DIMENSION,
            height: MAX_PHOTO_DIMENSION,
            fit: "cover",
            position: sharp.strategy.attention,
            withoutEnlargement: true,
          })
      : sharp(bytes)
          .rotate()
          .resize({ width: MAX_PHOTO_DIMENSION, height: MAX_PHOTO_DIMENSION, fit: "inside", withoutEnlargement: true });
    const resized =
      ext === "png"
        ? await pipeline.png({ quality: 82 }).toBuffer()
        : ext === "webp"
          ? await pipeline.webp({ quality: 82 }).toBuffer()
          : await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    console.log(`resizePhoto: ${bytes.length} -> ${resized.length} bytes`);
    return resized;
  } catch (err) {
    console.error("resizePhoto failed, storing original bytes unresized:", err);
    return bytes;
  }
}

// iPhone videos (mp4/mov share the same ISO-BMFF/QuickTime "moov" box
// layout, which is how getMp4DurationSeconds reads their length below), plus
// webm — the only format a browser's MediaRecorder can reliably produce
// without a server-side transcode, used by the story editor's client-side
// text-burn-in export (see StoryEditor.tsx). webm's duration isn't
// re-verified here the way mp4/mov's is (see saveVideoUpload) since it only
// ever arrives already length-capped by the editor's own source-video check.
const ALLOWED_VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
// Generous outer safety cap — MAX_VIDEO_SECONDS is the real limit; this just
// guards against an absurdly bloated file for its length.
const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150MB

// A single JPEG frame captured client-side (see src/lib/readVideoInfo.ts).
const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024; // 2MB
const MAX_OVERLAY_BYTES = 4 * 1024 * 1024; // 4MB

export class PhotoUploadError extends Error {}
export class VideoUploadError extends Error {}

/**
 * Directory uploaded media is written to. Deliberately outside /public:
 * on a host with a persistent disk (e.g. a Railway volume), this env var
 * points at that disk; locally it defaults to a plain top-level folder.
 * Files are served back out via the /media/[filename] route, not Next's
 * static /public handling.
 */
export function uploadsDir(): string {
  return process.env.UPLOADS_DIR || path.join(process.cwd(), "uploads");
}

async function saveUpload(ownerId: string, ext: string, bytes: Buffer): Promise<string> {
  const filename = `${ownerId}-${crypto.randomUUID()}.${ext}`;
  const dir = uploadsDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), bytes);
  return `/media/${filename}`;
}

/**
 * Validates and writes an uploaded photo, returning its public /media/...
 * path. Pass `{ square: true }` for a photo always displayed in a fixed 1:1
 * frame (currently just profile avatars) — see resizePhoto for why.
 */
export async function savePhotoUpload(
  file: File,
  ownerId: string,
  options: { square?: boolean } = {}
): Promise<string> {
  const ext = ALLOWED_PHOTO_TYPES[file.type];
  if (!ext) throw new PhotoUploadError("Photo must be a JPEG, PNG, or WebP image");
  if (file.size > MAX_PHOTO_BYTES) throw new PhotoUploadError(`Photo must be smaller than ${MAX_PHOTO_MB}MB`);
  const original = Buffer.from(await file.arrayBuffer());
  const bytes = await resizePhoto(original, ext, options);
  return saveUpload(ownerId, ext, bytes);
}

/** Validates and writes an uploaded video, returning its public /media/... path. */
export async function saveVideoUpload(
  file: File,
  ownerId: string,
  limits: { maxSeconds?: number; maxBytes?: number } = {}
): Promise<string> {
  const maxSeconds = limits.maxSeconds ?? MAX_VIDEO_SECONDS;
  const maxBytes = limits.maxBytes ?? MAX_VIDEO_BYTES;
  // A MediaRecorder-produced file's type always carries a codecs= parameter
  // (e.g. "video/webm;codecs=vp9,opus" — see StoryEditor's video export),
  // which an exact match against ALLOWED_VIDEO_TYPES would never match.
  const baseType = file.type.split(";")[0].trim();
  const ext = ALLOWED_VIDEO_TYPES[baseType];
  if (!ext) throw new VideoUploadError("Video must be MP4, MOV, or WebM");
  if (file.size > maxBytes) throw new VideoUploadError("Video is too large");

  const bytes = Buffer.from(await file.arrayBuffer());

  // webm has no equivalent cheap box-walk here (it's EBML, not ISO-BMFF) —
  // only mp4/mov get a hard server-side duration re-check; a webm only ever
  // reaches this route via the story editor's own export, whose source
  // video was already length-checked before editing began (see
  // StoriesBar's handleFileChange), and the export re-encodes in real time
  // without changing playback duration.
  if (ext !== "webm") {
    const duration = getMp4DurationSeconds(bytes);
    if (duration === null) {
      throw new VideoUploadError("Couldn't read that video — please try a different file");
    }
    if (duration > maxSeconds + 0.5) {
      throw new VideoUploadError(`Videos must be ${maxSeconds} seconds or under`);
    }
  }

  return saveUpload(ownerId, ext, bytes);
}

/**
 * Writes a client-captured video poster frame (see src/lib/readVideoInfo.ts).
 * Best-effort: returns null on anything unexpected rather than throwing,
 * since a missing thumbnail should never block the video upload itself.
 */
export async function saveVideoThumbnailUpload(file: File, ownerId: string): Promise<string | null> {
  if (file.type !== "image/jpeg" || file.size === 0 || file.size > MAX_THUMBNAIL_BYTES) return null;
  const original = Buffer.from(await file.arrayBuffer());
  const bytes = await resizePhoto(original, "jpg");
  return saveUpload(ownerId, "jpg", bytes);
}

/**
 * Writes the transparent text-layer PNG drawn over a clip's original video
 * (see StoryEditor's videoOverlay export). Stored as-is — re-encoding through
 * resizePhoto would palette-quantize the anti-aliased text edges. Best-effort
 * like thumbnails: null on anything unexpected.
 */
export async function saveVideoOverlayUpload(file: File, ownerId: string): Promise<string | null> {
  if (file.type !== "image/png" || file.size === 0 || file.size > MAX_OVERLAY_BYTES) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    const meta = await sharp(bytes).metadata();
    if (meta.format !== "png" || !meta.width || !meta.height || meta.width > 2160 || meta.height > 3840) return null;
  } catch {
    return null;
  }
  return saveUpload(ownerId, "png", bytes);
}

/**
 * Copies an already-uploaded file served at `servedPath` (e.g.
 * "/media/xyz.mp4") into a brand new file under `ownerId` — used to post an
 * existing post's own video/photo straight to Story (see
 * /api/stories/from-post) without the browser ever fetching the file into a
 * Blob and re-uploading it. That round trip was where real "share this
 * video to Story" failures turned out to be coming from: nothing stood
 * between a dropped connection mid-fetch and silently finishing with a
 * truncated copy — fetch() doesn't reject just because the stream closed
 * early. A plain filesystem copy can't fail that way, and skips re-running
 * saveVideoUpload's duration/size checks against a file that's already
 * known-good from when it was first uploaded. Returns null if the source
 * file is missing.
 */
export async function copyServedMedia(servedPath: string, ownerId: string): Promise<string | null> {
  const safeName = path.basename(servedPath);
  const ext = path.extname(safeName).replace(/^\./, "").toLowerCase();
  if (!ext) return null;
  let bytes: Buffer;
  try {
    bytes = await readFile(path.join(uploadsDir(), safeName));
  } catch {
    return null;
  }
  return saveUpload(ownerId, ext, bytes);
}

/**
 * Reads an MP4/MOV file's duration by walking its ISO-BMFF box tree to the
 * "moov" > "mvhd" atom, which stores the timescale and total duration —
 * no ffmpeg dependency needed. Returns null if the box structure isn't
 * what's expected, rather than throwing.
 */
function getMp4DurationSeconds(buffer: Buffer): number | null {
  try {
    const moov = findBox(buffer, 0, buffer.length, "moov");
    if (!moov) return null;
    const mvhd = findBox(buffer, moov.contentStart, moov.contentStart + moov.contentSize, "mvhd");
    if (!mvhd) return null;

    const version = buffer.readUInt8(mvhd.contentStart);
    const base = mvhd.contentStart + 4; // skip 1-byte version + 3-byte flags
    if (version === 1) {
      const timescale = buffer.readUInt32BE(base + 16);
      const duration = Number(buffer.readBigUInt64BE(base + 20));
      return timescale > 0 ? duration / timescale : null;
    }
    const timescale = buffer.readUInt32BE(base + 8);
    const duration = buffer.readUInt32BE(base + 12);
    return timescale > 0 ? duration / timescale : null;
  } catch {
    return null;
  }
}

/** Finds the first direct-child box of the given type within [start, end). */
function findBox(
  buffer: Buffer,
  start: number,
  end: number,
  type: string
): { contentStart: number; contentSize: number } | null {
  let offset = start;
  while (offset + 8 <= end) {
    const size = buffer.readUInt32BE(offset);
    const boxType = buffer.toString("ascii", offset + 4, offset + 8);
    let headerSize = 8;
    let boxSize = size;
    if (size === 1) {
      boxSize = Number(buffer.readBigUInt64BE(offset + 8));
      headerSize = 16;
    } else if (size === 0) {
      boxSize = end - offset;
    }
    if (boxSize < headerSize) return null;

    if (boxType === type) {
      return { contentStart: offset + headerSize, contentSize: boxSize - headerSize };
    }
    offset += boxSize;
  }
  return null;
}
