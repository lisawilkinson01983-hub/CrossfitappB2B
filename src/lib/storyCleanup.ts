import { unlink } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { uploadsDir } from "@/lib/uploads";

/**
 * Deletes expired stories (see Story.expiresAt) along with their photo/
 * video/thumbnail files on disk. "Expiring" previously only meant no longer
 * being queried into the active list — the row and its media stayed on disk
 * forever, even though a story is meant to be a 24-hour, ephemeral format.
 * Run periodically by the scheduler in src/instrumentation.ts.
 *
 * Deleting the Story row itself is safe: StoryMention/StoryView and its own
 * Notifications cascade-delete with it, and a Message that replied to it
 * just has its storyId set to null (see schema.prisma), keeping the message
 * itself intact. Every story's photo/video/thumbnail is also its own
 * independently-uploaded file (see savePhotoUpload/saveVideoUpload/
 * copyServedMedia in lib/uploads.ts) — never the same file referenced by
 * another record — so deleting it here can't break anything else.
 */
export async function cleanupExpiredStories(now = new Date()): Promise<number> {
  const expired = await prisma.story.findMany({
    where: { expiresAt: { lt: now } },
    select: { id: true, photo: true, video: true, videoThumbnail: true },
  });
  if (expired.length === 0) return 0;

  const dir = uploadsDir();
  for (const story of expired) {
    for (const servedPath of [story.photo, story.video, story.videoThumbnail]) {
      if (!servedPath) continue;
      // Same path.basename safety as /media/[filename] — these are always
      // server-generated paths, but there's no reason to trust that blindly
      // here either.
      await unlink(path.join(dir, path.basename(servedPath))).catch(() => {});
    }
  }

  await prisma.story.deleteMany({ where: { id: { in: expired.map((s) => s.id) } } });
  return expired.length;
}
