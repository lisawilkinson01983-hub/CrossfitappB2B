import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { commentSchema } from "@/lib/validation";
import { extractMentionIds } from "@/lib/mentions";
import { summarizeReactions } from "@/lib/reactions";
import { checkRateLimit } from "@/lib/rateLimit";
import { parseFormData } from "@/lib/http";
import { hiddenAuthorIds, visibleClipWhere } from "@/lib/clips";
import { PhotoUploadError, VideoUploadError, savePhotoUpload, saveVideoThumbnailUpload, saveVideoUpload } from "@/lib/uploads";

/** Comments on a clip — same API shape as PB comments, so the shared CommentsPopout drives it. */

const authorSelect = { select: { id: true, name: true } } as const;

async function findVisibleClip(viewerId: string, clipId: string) {
  return prisma.clip.findFirst({
    where: { ...(await visibleClipWhere(viewerId)), id: clipId },
    select: { id: true, userId: true },
  });
}

type CommentRow = {
  id: string;
  text: string;
  gifUrl: string | null;
  photo: string | null;
  video: string | null;
  videoThumbnail: string | null;
  createdAt: Date;
  parentId: string | null;
  userId: string;
  user: { id: string; name: string };
};

function toView(c: CommentRow, viewerId: string, reactions: ReturnType<typeof summarizeReactions> = []) {
  return {
    id: c.id,
    text: c.text,
    gifUrl: c.gifUrl,
    photo: c.photo,
    video: c.video,
    videoThumbnail: c.videoThumbnail,
    createdAt: c.createdAt,
    author: c.user,
    parentId: c.parentId,
    isMine: c.userId === viewerId,
    reactions,
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const { id } = await params;
  if (!(await findVisibleClip(session.user.id, id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const hidden = await hiddenAuthorIds(session.user.id);
  const comments = await prisma.clipComment.findMany({
    where: {
      clipId: id,
      ...(hidden.length ? { userId: { notIn: hidden } } : {}),
      user: { deletedAt: null, suspendedAt: null },
    },
    orderBy: { createdAt: "asc" },
    include: { user: authorSelect, reactions: { select: { emoji: true, userId: true } } },
  });

  return NextResponse.json({
    comments: comments.map((c) => toView(c, session.user.id, summarizeReactions(c.reactions, session.user.id))),
  });
}

async function resolveParent(clipId: string, rawParentId: unknown) {
  if (typeof rawParentId !== "string" || !rawParentId) return null;
  const parent = await prisma.clipComment.findUnique({
    where: { id: rawParentId },
    select: { id: true, userId: true, clipId: true },
  });
  return parent && parent.clipId === clipId ? parent : null;
}

async function notifyCommentCreated(
  clip: { id: string; userId: string },
  parent: { userId: string } | null,
  actorId: string,
  text: string
) {
  // A reply notifies the parent comment's author; a top-level comment the
  // clip's author — same split as post comments.
  const recipientId = parent ? parent.userId : clip.userId;
  const notified = [actorId];
  if (recipientId !== actorId) {
    await prisma.notification.create({ data: { userId: recipientId, actorId, type: parent ? "CLIP_COMMENT_REPLY" : "CLIP_COMMENT", clipId: clip.id } });
    notified.push(recipientId);
  }
  const mentionIds = extractMentionIds(text).filter((uid) => !notified.includes(uid));
  if (mentionIds.length === 0) return;
  const users = await prisma.user.findMany({ where: { id: { in: mentionIds } }, select: { id: true } });
  if (users.length === 0) return;
  await prisma.notification.createMany({
    data: users.map((u) => ({ userId: u.id, actorId, type: "CLIP_COMMENT_MENTION" as const, clipId: clip.id })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const viewerId = session.user.id;
  const { id } = await params;
  const clip = await findVisibleClip(viewerId, id);
  if (!clip) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const rateLimit = checkRateLimit(viewerId, "clip-comment", { limit: 60, windowMs: 60 * 60 * 1000 });
  if (!rateLimit.ok) {
    return NextResponse.json({ error: "You're commenting too fast. Please slow down." }, { status: 429 });
  }

  let data: {
    text: string;
    gifUrl?: string | null;
    photo?: string | null;
    video?: string | null;
    videoThumbnail?: string | null;
  };
  let rawParentId: unknown;

  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const formData = await parseFormData(req);
    if (!formData) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const rawText = formData.get("text");
    const text = typeof rawText === "string" ? rawText.trim().slice(0, 1000) : "";
    rawParentId = formData.get("parentId");

    const videoFile = formData.get("video");
    const photoFile = formData.get("photo");
    if (videoFile instanceof File && videoFile.size > 0) {
      let video: string;
      try {
        video = await saveVideoUpload(videoFile, viewerId);
      } catch (err) {
        if (err instanceof VideoUploadError) return NextResponse.json({ error: err.message }, { status: 400 });
        throw err;
      }
      const thumbnailFile = formData.get("thumbnail");
      const videoThumbnail =
        thumbnailFile instanceof File && thumbnailFile.size > 0
          ? await saveVideoThumbnailUpload(thumbnailFile, viewerId)
          : null;
      data = { text, video, videoThumbnail };
    } else if (photoFile instanceof File && photoFile.size > 0) {
      try {
        data = { text, photo: await savePhotoUpload(photoFile, viewerId) };
      } catch (err) {
        if (err instanceof PhotoUploadError) return NextResponse.json({ error: err.message }, { status: 400 });
        throw err;
      }
    } else {
      return NextResponse.json({ error: "Add a photo or video" }, { status: 400 });
    }
  } else {
    const body = await req.json().catch(() => null);
    const parsed = commentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    rawParentId = body?.parentId;
    data = { text: parsed.data.text, gifUrl: parsed.data.gifUrl ?? null };
  }

  const parent = await resolveParent(clip.id, rawParentId);
  if (rawParentId && !parent) {
    return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  }

  const comment = await prisma.clipComment.create({
    data: { ...data, clipId: clip.id, userId: viewerId, parentId: parent?.id ?? null },
    include: { user: authorSelect },
  });

  await notifyCommentCreated(clip, parent, viewerId, data.text);

  return NextResponse.json({ comment: toView(comment, viewerId) });
}
