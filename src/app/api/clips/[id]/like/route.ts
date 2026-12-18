import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { visibleClipWhere } from "@/lib/clips";

async function likeCount(clipId: string) {
  return prisma.clipLike.count({ where: { clipId } });
}

/** Likes a clip (idempotent) and lets its author know — once per liker, not again after an unlike/re-like. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const { id } = await params;
  const clip = await prisma.clip.findFirst({
    where: { ...(await visibleClipWhere(session.user.id)), id },
    select: { id: true, userId: true },
  });
  if (!clip) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const existing = await prisma.clipLike.findUnique({
    where: { clipId_userId: { clipId: id, userId: session.user.id } },
  });
  if (!existing) {
    await prisma.clipLike.create({ data: { clipId: id, userId: session.user.id } });
    if (clip.userId !== session.user.id) {
      const alreadyNotified = await prisma.notification.findFirst({
        where: { userId: clip.userId, actorId: session.user.id, type: "LIKE", clipId: id },
        select: { id: true },
      });
      if (!alreadyNotified) {
        await prisma.notification.create({
          data: { userId: clip.userId, actorId: session.user.id, type: "LIKE", clipId: id },
        });
      }
    }
  }
  return NextResponse.json({ liked: true, likeCount: await likeCount(id) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const { id } = await params;
  await prisma.clipLike.deleteMany({ where: { clipId: id, userId: session.user.id } });
  return NextResponse.json({ liked: false, likeCount: await likeCount(id) });
}
