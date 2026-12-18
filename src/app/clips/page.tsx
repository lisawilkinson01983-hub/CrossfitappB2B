import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isProfileSetupComplete } from "@/lib/profileSetup";
import { BottomTabBar } from "@/components/BottomTabBar";
import { loadClipsPage } from "@/lib/clips";
import { ClipsFeed } from "./ClipsFeed";

/**
 * The Clips tab — Box 2 Box's take on Instagram Reels: a full-screen,
 * swipe-up feed of every athlete's photo and video clips, public to all
 * (see the Clip model). Deliberately skips NavBar's beige header so the
 * clip fills the screen; ClipsFeed draws its own overlay header instead.
 */
export default async function ClipsPage({ searchParams }: { searchParams: Promise<{ clip?: string; comments?: string; user?: string; shared?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const me = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, photo: true, accountType: true, area: true, affiliateGym: true, levels: true },
  });
  if (!me) redirect("/login");
  if (!isProfileSetupComplete(me)) redirect("/profile/setup");

  const { clip: startClipId, comments, user: authorId, shared } = await searchParams;
  const { clips, nextCursor } = await loadClipsPage(me.id, { startClipId, authorId });
  const author =
    authorId && authorId !== me.id
      ? await prisma.user.findUnique({ where: { id: authorId }, select: { id: true, name: true } })
      : authorId === me.id
        ? { id: me.id, name: me.name }
        : null;

  return (
    <>
      <ClipsFeed
        initialClips={clips}
        initialCursor={nextCursor}
        commentsClipId={comments === "1" && startClipId ? startClipId : null}
        author={author}
        openShared={shared === "1"}
        currentUser={{ id: me.id, name: me.name, photo: me.photo }}
      />
      <BottomTabBar />
    </>
  );
}
