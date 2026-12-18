import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimit";
import { parseFormData } from "@/lib/http";
import { MAX_CLIP_VIDEO_BYTES, MAX_CLIP_VIDEO_SECONDS } from "@/lib/media";
import {
  PhotoUploadError,
  VideoUploadError,
  savePhotoUpload,
  saveVideoOverlayUpload,
  saveVideoThumbnailUpload,
  saveVideoUpload,
} from "@/lib/uploads";
import { MAX_STORY_MENTIONS } from "@/lib/stories";
import { MAX_CLIP_CAPTION_LENGTH, clipInclude, loadClipsPage, toClipCards } from "@/lib/clips";

/** One page of the Clips tab — every athlete's clips, newest first (see loadClipsPage). */
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const sp = new URL(req.url).searchParams;
  return NextResponse.json(
    await loadClipsPage(session.user.id, { before: sp.get("before"), authorId: sp.get("user") })
  );
}

/**
 * Posts a clip: a photo, or a video with its client-captured poster frame —
 * the same multipart shape as a story, since clips are made in the same
 * editor. Unlike a story there's no text-only option: a clip always has
 * something to watch.
 */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const rateLimit = checkRateLimit(session.user.id, "create-clip", { limit: 20, windowMs: 60 * 60 * 1000 });
  if (!rateLimit.ok) {
    return NextResponse.json({ error: "You're posting too many clips. Please slow down." }, { status: 429 });
  }

  const formData = await parseFormData(req);
  if (!formData) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const rawCaption = formData.get("caption");
  const caption = typeof rawCaption === "string" ? rawCaption.trim() : "";
  if (caption.length > MAX_CLIP_CAPTION_LENGTH) {
    return NextResponse.json({ error: `Captions are limited to ${MAX_CLIP_CAPTION_LENGTH} characters` }, { status: 400 });
  }

  const photoFile = formData.get("photo");
  const videoFile = formData.get("video");
  let photo: string | null = null;
  let video: string | null = null;
  let videoThumbnail: string | null = null;
  let videoOverlay: string | null = null;

  if (videoFile instanceof File && videoFile.size > 0) {
    try {
      video = await saveVideoUpload(videoFile, session.user.id, {
        maxSeconds: MAX_CLIP_VIDEO_SECONDS,
        maxBytes: MAX_CLIP_VIDEO_BYTES,
      });
    } catch (err) {
      if (err instanceof VideoUploadError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }
    const thumbnailFile = formData.get("thumbnail");
    if (thumbnailFile instanceof File && thumbnailFile.size > 0) {
      videoThumbnail = await saveVideoThumbnailUpload(thumbnailFile, session.user.id);
    }
    const overlayFile = formData.get("overlay");
    if (overlayFile instanceof File && overlayFile.size > 0) {
      videoOverlay = await saveVideoOverlayUpload(overlayFile, session.user.id);
    }
  } else if (photoFile instanceof File && photoFile.size > 0) {
    try {
      photo = await savePhotoUpload(photoFile, session.user.id);
    } catch (err) {
      if (err instanceof PhotoUploadError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }
  } else {
    return NextResponse.json({ error: "Add a photo or video" }, { status: 400 });
  }

  const rawMentionIds = formData.getAll("mentionedUserIds").filter((v): v is string => typeof v === "string");
  const candidateMentionIds = Array.from(new Set(rawMentionIds)).filter((id) => id !== session.user.id);
  const taggedUsers =
    candidateMentionIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: candidateMentionIds.slice(0, MAX_STORY_MENTIONS) }, deletedAt: null },
          select: { id: true },
        })
      : [];

  const clip = await prisma.clip.create({
    data: {
      userId: session.user.id,
      photo,
      video,
      videoThumbnail,
      videoOverlay,
      caption: caption || null,
      mentions: { create: taggedUsers.map((u) => ({ userId: u.id })) },
    },
    include: clipInclude,
  });

  if (taggedUsers.length > 0) {
    await prisma.notification.createMany({
      data: taggedUsers.map((u) => ({
        userId: u.id,
        actorId: session.user.id,
        type: "MENTION" as const,
        clipId: clip.id,
      })),
    });
  }

  const [card] = await toClipCards([clip], session.user.id);
  return NextResponse.json({ clip: card });
}
