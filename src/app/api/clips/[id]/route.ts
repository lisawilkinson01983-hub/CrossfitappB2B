import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Lets the author delete their own clip. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { id } = await params;
  const clip = await prisma.clip.findUnique({ where: { id }, select: { userId: true } });
  if (!clip) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (clip.userId !== session.user.id) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }

  await prisma.clip.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
