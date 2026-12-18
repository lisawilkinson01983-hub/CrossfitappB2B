/** Shared between the client (composer) and server (upload validation). */
export const MAX_VIDEO_SECONDS = 60;

// Every photo gets resized down to 1600px/quality 82 on the server regardless
// of how it comes in (see resizePhoto in src/lib/uploads.ts), so this isn't
// protecting storage or bandwidth after the fact — it only needs to be high
// enough that a real phone camera photo (a modern phone's default JPEG
// routinely runs 6-10MB+, more on a high-megapixel sensor) doesn't get
// rejected outright. 5MB was too tight for that and caused an otherwise
// perfectly good multi-photo post to fail outright over one oversized photo;
// 15MB still wasn't enough for some phones' full-resolution/ProRAW-adjacent
// JPEGs, so raised again.
export const MAX_PHOTO_MB = 50;
export const MAX_PHOTO_BYTES = MAX_PHOTO_MB * 1024 * 1024;

// Clips allow longer videos than everywhere else (posts, stories, messages)
// — like Reels, they're the place for a full WOD or lift sequence. The byte
// cap stays under the 200MB request limit in next.config.mjs.
export const MAX_CLIP_VIDEO_SECONDS = 180;
export const MAX_CLIP_VIDEO_MB = 190;
export const MAX_CLIP_VIDEO_BYTES = MAX_CLIP_VIDEO_MB * 1024 * 1024;
