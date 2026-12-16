import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NavBar } from "@/components/NavBar";
import { SectionOnboarding } from "@/components/SectionOnboarding";
import { StoriesBar } from "@/components/StoriesBar";
import { FEED_PAGE_SIZE, postCardInclude, toPostCardData } from "@/lib/posts";
import { summarizeReactions } from "@/lib/reactions";
import { PostComposer } from "./PostComposer";
import { FeedPostList } from "./FeedPostList";
import { ResultsPrompt } from "@/components/ResultsPrompt";

export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ post?: string; comment?: string; story?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const { post: highlightPostId, comment: highlightCommentId, story: autoOpenStoryId } = await searchParams;

  // Timing this to separate "the page's own data-fetching is slow" from "the
  // images are slow once the page has already rendered" — reported lag
  // persisted after confirming images are now small, so this rules in/out
  // the query itself as the remaining cause.
  const fetchStart = Date.now();

  const [currentUser, blocked, muted] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { hasSeenFeedTour: true, accountType: true, status: true, name: true, photo: true },
    }),
    prisma.block.findMany({ where: { blockerId: session.user.id }, select: { blockedId: true } }),
    prisma.mute.findMany({ where: { userId: session.user.id }, select: { mutedUserId: true } }),
  ]);
  const hiddenUserIds = [...blocked.map((b) => b.blockedId), ...muted.map((m) => m.mutedUserId)];

  const statusUsers = await prisma.user.findMany({
    where: { status: { not: null }, id: { notIn: [...hiddenUserIds, session.user.id] } },
    orderBy: { statusUpdatedAt: "desc" },
    take: 30,
    select: {
      id: true,
      name: true,
      photo: true,
      status: true,
      statusReactionsReceived: { select: { emoji: true, reactorId: true } },
    },
  });
  const statusBarEntries = statusUsers.map((u) => ({
    id: u.id,
    name: u.name,
    photo: u.photo,
    status: u.status!,
    reactions: summarizeReactions(
      u.statusReactionsReceived.map((r) => ({ emoji: r.emoji, userId: r.reactorId })),
      session.user.id
    ),
  }));

  const posts = await prisma.post.findMany({
    where: { userId: { notIn: hiddenUserIds }, sharedToFeed: true },
    orderBy: { createdAt: "desc" },
    take: FEED_PAGE_SIZE + 1,
    include: postCardInclude,
  });
  console.log(`/feed: data fetch took ${Date.now() - fetchStart}ms (${posts.length} posts)`);
  const hasMore = posts.length > FEED_PAGE_SIZE;
  const page = posts.slice(0, FEED_PAGE_SIZE);

  let initialPosts = page.map((p) => toPostCardData(p, session.user.id));

  // A notification can point at a post older than the first page — make sure
  // it's still there to pop open, even though "Load more" hasn't reached it.
  if (highlightPostId && !initialPosts.some((p) => p.id === highlightPostId)) {
    const highlighted = await prisma.post.findFirst({
      where: { id: highlightPostId, userId: { notIn: hiddenUserIds }, sharedToFeed: true },
      include: postCardInclude,
    });
    if (highlighted) {
      initialPosts = [toPostCardData(highlighted, session.user.id), ...initialPosts];
    }
  }

  return (
    // No horizontal padding here — ordinary posts in FeedPostList run their
    // media edge to edge, full device width. Everything else that still
    // wants a gutter (the tour card, nav, stories, composer) gets its own
    // px-4 wrapper below instead of inheriting one from `main`. bg-b2b-bg
    // (not the page's own beige bg-b2b-page) so the feed reads as one
    // continuous white surface, gold/charcoal brand accents standing out
    // against it, rather than a beige backdrop behind white post cards.
    <main className="mx-auto min-h-[calc(100vh-env(safe-area-inset-top))] max-w-2xl bg-b2b-bg pt-8 pb-28">
      <div className="px-4">
        {!currentUser?.hasSeenFeedTour && (
          <SectionOnboarding
            section="feed"
            cards={[
              {
                emoji: "🏠",
                title: "Feed",
                body: "See workouts, PBs, and updates from people you follow — and post your own.",
              },
            ]}
          />
        )}
        <NavBar surface="bg" />
        <ResultsPrompt />

        <div className="mt-4">
          <StoriesBar
            currentUser={{ id: session.user.id, name: currentUser?.name ?? "You", photo: currentUser?.photo ?? null }}
            myStatus={currentUser?.status ?? null}
            statusEntries={statusBarEntries}
            autoOpenStoryId={autoOpenStoryId}
          />
        </div>

        <div className="mt-4">
          <PostComposer
            currentUserName={currentUser?.name ?? "You"}
            currentUserPhoto={currentUser?.photo ?? null}
            canPostWorkout={currentUser?.accountType === "ATHLETE"}
          />
        </div>
      </div>

      <FeedPostList
        initialPosts={initialPosts}
        initialCursor={page.length > 0 ? page[page.length - 1].id : null}
        initialHasMore={hasMore}
        currentUserId={session.user.id}
        highlightPostId={highlightPostId}
        highlightCommentId={highlightCommentId}
      />
    </main>
  );
}
