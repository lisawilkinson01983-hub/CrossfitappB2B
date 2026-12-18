import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CLIPS_PAGE_SIZE, type ClipCardData } from "@/lib/clipShared";

export { CLIPS_PAGE_SIZE, MAX_CLIP_CAPTION_LENGTH, type ClipCardData } from "@/lib/clipShared";

export const clipInclude = {
  user: { select: { id: true, name: true, photo: true } },
  mentions: { select: { user: { select: { id: true, name: true } } } },
  _count: { select: { likes: true, comments: true } },
} satisfies Prisma.ClipInclude;

type ClipRow = Prisma.ClipGetPayload<{ include: typeof clipInclude }>;

/**
 * Who a viewer never sees clips from: people they've blocked or muted, and
 * anyone who has blocked them. Clips are otherwise public — follower lists
 * and private profiles don't narrow this down at all.
 */
export async function hiddenAuthorIds(viewerId: string): Promise<string[]> {
  const [blocked, blockedBy, muted] = await Promise.all([
    prisma.block.findMany({ where: { blockerId: viewerId }, select: { blockedId: true } }),
    prisma.block.findMany({ where: { blockedId: viewerId }, select: { blockerId: true } }),
    prisma.mute.findMany({ where: { userId: viewerId }, select: { mutedUserId: true } }),
  ]);
  return [...blocked.map((b) => b.blockedId), ...blockedBy.map((b) => b.blockerId), ...muted.map((m) => m.mutedUserId)];
}

/** Clips the viewer is allowed to see: everyone's, minus hidden authors and suspended/deleted accounts. */
export async function visibleClipWhere(viewerId: string): Promise<Prisma.ClipWhereInput> {
  const hidden = await hiddenAuthorIds(viewerId);
  return {
    userId: hidden.length ? { notIn: hidden } : undefined,
    user: { deletedAt: null, suspendedAt: null },
  };
}

/** Turns raw rows into what the Clips tab renders — likes and follow state are worked out per viewer in two batched queries, not one per clip. */
export async function toClipCards(rows: ClipRow[], viewerId: string): Promise<ClipCardData[]> {
  if (rows.length === 0) return [];
  const clipIds = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.userId))).filter((id) => id !== viewerId);

  const [myLikes, following, pending] = await Promise.all([
    prisma.clipLike.findMany({ where: { userId: viewerId, clipId: { in: clipIds } }, select: { clipId: true } }),
    authorIds.length
      ? prisma.follow.findMany({
          where: { followerId: viewerId, followingId: { in: authorIds } },
          select: { followingId: true },
        })
      : Promise.resolve([]),
    authorIds.length
      ? prisma.followRequest.findMany({
          where: { requesterId: viewerId, targetId: { in: authorIds }, status: "PENDING" },
          select: { targetId: true },
        })
      : Promise.resolve([]),
  ]);
  const liked = new Set(myLikes.map((l) => l.clipId));
  const followingIds = new Set(following.map((f) => f.followingId));
  const pendingIds = new Set(pending.map((p) => p.targetId));

  return rows.map((r) => ({
    id: r.id,
    photo: r.photo,
    video: r.video,
    videoThumbnail: r.videoThumbnail,
    videoOverlay: r.videoOverlay,
    caption: r.caption,
    createdAt: r.createdAt.toISOString(),
    author: r.user,
    mentions: r.mentions.map((m) => m.user),
    likeCount: r._count.likes,
    commentCount: r._count.comments,
    likedByMe: liked.has(r.id),
    isMine: r.userId === viewerId,
    followStatus: followingIds.has(r.userId) ? "following" : pendingIds.has(r.userId) ? "pending" : "none",
  }));
}

/**
 * One page of the Clips tab, newest first. `startClipId` (a deep link from a
 * notification or a shared link) puts that clip first, then carries on with
 * everything else. `before` is the cursor for the next page.
 */
export async function loadClipsPage(
  viewerId: string,
  {
    before,
    startClipId,
    authorId,
  }: { before?: string | null; startClipId?: string | null; authorId?: string | null } = {}
): Promise<{ clips: ClipCardData[]; nextCursor: string | null }> {
  // authorId: just one athlete's clips (opened from their profile grid).
  const base = await visibleClipWhere(viewerId);
  const where: Prisma.ClipWhereInput = authorId ? { AND: [base, { userId: authorId }] } : base;

  let first: ClipRow | null = null;
  if (startClipId && !before) {
    first = await prisma.clip.findFirst({ where: { ...where, id: startClipId }, include: clipInclude });
  }

  // From a profile grid, carry on to that athlete's older clips after the
  // one tapped (like Instagram); in the main feed the start clip is just
  // pinned to the top of the normal newest-first list.
  const cursorRow = before
    ? await prisma.clip.findUnique({ where: { id: before }, select: { createdAt: true } })
    : authorId && first
      ? { createdAt: first.createdAt }
      : null;

  const rows = await prisma.clip.findMany({
    where: {
      ...where,
      ...(cursorRow ? { createdAt: { lt: cursorRow.createdAt } } : {}),
      ...(first ? { id: { not: first.id } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CLIPS_PAGE_SIZE + 1,
    include: clipInclude,
  });

  const hasMore = rows.length > CLIPS_PAGE_SIZE;
  const page = rows.slice(0, CLIPS_PAGE_SIZE);
  const all = first ? [first, ...page] : page;
  return {
    clips: await toClipCards(all, viewerId),
    nextCursor: hasMore ? page[page.length - 1].id : null,
  };
}

export type ProfileClipThumb = {
  id: string;
  thumbnail: string | null;
  video: string | null;
  likeCount: number;
};

/** The grid of an athlete's clips on their profile — newest first, just what a tile needs. */
export async function loadProfileClipThumbs(
  viewerId: string,
  authorId: string,
  take = 60
): Promise<{ clips: ProfileClipThumb[]; total: number }> {
  const where: Prisma.ClipWhereInput = { AND: [await visibleClipWhere(viewerId), { userId: authorId }] };
  const [rows, total] = await Promise.all([
    prisma.clip.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      select: { id: true, photo: true, video: true, videoThumbnail: true, _count: { select: { likes: true } } },
    }),
    prisma.clip.count({ where }),
  ]);
  return {
    clips: rows.map((r) => ({
      id: r.id,
      thumbnail: r.videoThumbnail ?? r.photo,
      video: r.video,
      likeCount: r._count.likes,
    })),
    total,
  };
}
