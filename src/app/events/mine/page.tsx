import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NavBar } from "@/components/NavBar";
import { CollapsibleSearch } from "@/components/CollapsibleSearch";
import { SectionOnboarding } from "@/components/SectionOnboarding";
import { PinButton } from "@/components/PinButton";
import { EventEngagementButtons } from "@/components/EventEngagementButtons";
import { distanceMiles, ensureUserAreaCoords, ensureEventCoords } from "@/lib/geocode";
import { formatEventDate } from "@/lib/eventDate";
import { isCompetitionEvent } from "@/lib/labels";
import { EditIcon } from "@/components/EditIcon";
import { MyTeamsTab } from "./MyTeamsTab";

// Shown behind a list card's thumbnail when the event has no photo — same
// pattern as Discover's own events list and the event page's hero, so a
// photo-less event reads as "on brand" here too rather than a blank tile.
const NO_PHOTO_PATTERN = {
  backgroundImage:
    "repeating-linear-gradient(135deg, rgba(184,132,42,0.22) 0px, rgba(184,132,42,0.22) 2px, transparent 2px, transparent 18px)",
};

export default async function MyEventsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; openTeam?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  const sp = await searchParams;
  // "socials" is accepted as an alias of "upcoming" so old links/bookmarks
  // to the now-merged tab still land somewhere sensible.
  const tab =
    sp.tab === "past" ? "past" : sp.tab === "teams" ? "teams" : "upcoming";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const now = new Date();
  // An event's "effective end" is endDate if it has one, otherwise date —
  // so a multi-day event still counts as upcoming until its last day, not
  // just its start day. Both kinds land in "Past events" once expired —
  // only the two upcoming tabs split on competition vs. not.
  const effectiveEndFilter: Prisma.EventWhereInput["OR"] =
    tab === "past"
      ? [{ endDate: null, date: { lt: now } }, { endDate: { lt: now } }]
      : [{ endDate: null, date: { gte: now } }, { endDate: { gte: now } }];

  const where: Prisma.EventWhereInput = {
    AND: [
      { OR: [{ participants: { some: { userId } } }, { interests: { some: { userId } } }] },
      { OR: effectiveEndFilter },
      ...(q ? [{ OR: [{ name: { contains: q } }, { location: { contains: q } }] }] : []),
    ],
  };

  // The teams tab has its own entirely different data shape (see
  // MyTeamsTab) — no point running the events/distance query for it.
  const [events, pins, currentUser] = await Promise.all([
    tab === "teams"
      ? Promise.resolve([])
      : prisma.event.findMany({
          where,
          orderBy: { date: tab === "past" ? "desc" : "asc" },
          include: {
            participants: { select: { userId: true } },
            interests: { select: { userId: true } },
          },
        }),
    prisma.eventPin.findMany({ where: { userId }, select: { eventId: true } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { area: true, areaLat: true, areaLng: true, hasSeenEventsTour: true, isAdmin: true },
    }),
  ]);

  const pinnedIds = new Set(pins.map((p) => p.eventId));

  const myCoords =
    currentUser && tab !== "teams" ? await ensureUserAreaCoords({ id: userId, ...currentUser }, { background: true }) : null;

  const eventsWithDistance = await Promise.all(
    events.map(async (event) => {
      const coords = myCoords ? await ensureEventCoords(event, { background: true }) : null;
      const miles = coords && myCoords ? distanceMiles(myCoords, coords) : null;
      return { event, miles, pinned: pinnedIds.has(event.id) };
    }),
  );

  const visibleEvents = [...eventsWithDistance].sort((a, b) => Number(b.pinned) - Number(a.pinned));

  return (
    <main className="mx-auto min-h-[calc(100vh-env(safe-area-inset-top))] max-w-2xl bg-b2b-bg px-4 pt-8 pb-28">
      {!currentUser?.hasSeenEventsTour && (
        <SectionOnboarding
          section="events"
          finishLabel="Close"
          cards={[
            {
              emoji: "📅",
              title: "My Events",
              body: "Found an event? Tap Participate or Interested and it'll show up on your profile, so others can see what you've got coming up.",
            },
            {
              emoji: "🤝",
              title: "Find a Team",
              body: "Short a teammate, or a whole team? Post a notice on the event page to find one — or set an alert to get notified the moment someone matching your criteria posts. You can also chat with fellow competitors in that event's Message Board.",
            },
          ]}
        />
      )}
      <NavBar
        title="My Events"
        surface="bg"
        action={
          <Link
            href="/events/submit"
            className="rounded bg-b2b-pink px-3 py-1.5 text-sm font-medium text-white hover:bg-b2b-pink-dark"
          >
            Create Event
          </Link>
        }
      />

      <div className="mt-4 flex gap-4 border-b border-b2b-purple/10 text-sm font-medium">
        <Link
          href="/events/mine?tab=upcoming"
          className={`pb-2 ${tab === "upcoming" ? "border-b-2 border-b2b-pink text-b2b-pink" : "text-b2b-ink/40"}`}
        >
          Upcoming events
        </Link>
        <Link
          href="/events/mine?tab=past"
          className={`pb-2 ${tab === "past" ? "border-b-2 border-b2b-pink text-b2b-pink" : "text-b2b-ink/40"}`}
        >
          Past events
        </Link>
        <Link
          href="/events/mine?tab=teams"
          className={`pb-2 ${tab === "teams" ? "border-b-2 border-b2b-pink text-b2b-pink" : "text-b2b-ink/40"}`}
        >
          My Teams
        </Link>
      </div>

      {tab === "teams" ? (
        <MyTeamsTab userId={userId} openTeamId={sp.openTeam} />
      ) : (
      <div className="mt-4 flex flex-col gap-6">
        <CollapsibleSearch label="Search my events by name or area" defaultOpen={!!q}>
          <form method="GET" className="flex flex-col gap-3">
            <input type="hidden" name="tab" value={tab} />
            <label htmlFor="q" className="sr-only">
              Search my events by name or area
            </label>
            <input
              id="q"
              name="q"
              type="text"
              placeholder="Search my events by name or area"
              defaultValue={q}
              className="w-full rounded border border-gray-300 px-3 py-2 text-base focus:border-b2b-pink focus:outline-none"
            />
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="shrink-0 rounded bg-b2b-pink px-4 py-2 text-sm font-medium text-white hover:bg-b2b-pink-dark"
              >
                Search
              </button>
              {q && (
                <a href={`/events/mine?tab=${tab}`} className="text-xs text-b2b-ink/50 hover:underline">
                  Clear search
                </a>
              )}
              <Link href="/discover?view=events" className="text-xs text-b2b-ink/50 hover:underline">
                Browse all events
              </Link>
            </div>
          </form>
        </CollapsibleSearch>

        {visibleEvents.length === 0 ? (
          <p className="text-b2b-ink/50">
            {q
              ? "No events match that search."
              : tab === "past"
                ? "No past events yet."
                : "You're not participating in or interested in any upcoming events yet."}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {visibleEvents.map(({ event, miles, pinned }) => {
              const isParticipating = event.participants.some((p) => p.userId === userId);
              const isInterested = event.interests.some((i) => i.userId === userId);
              return (
                <div
                  key={event.id}
                  className={`relative rounded-2xl bg-b2b-card p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_18px_-14px_rgba(35,34,35,0.3)] ${
                    pinned ? "ring-1 ring-b2b-pink/40" : ""
                  } ${tab === "past" ? "opacity-75" : ""}`}
                >
                  {tab === "upcoming" && isCompetitionEvent(event) && event.isPrivate && (
                    <span
                      title="Private competition"
                      className="absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-b2b-card text-sm shadow"
                    >
                      🔒
                    </span>
                  )}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className="relative h-[84px] w-[84px] shrink-0 overflow-hidden rounded-2xl bg-b2b-ink"
                        style={event.photo ? undefined : NO_PHOTO_PATTERN}
                      >
                        {event.photo ? (
                          <Image src={event.photo} alt="" fill sizes="84px" className="object-cover" />
                        ) : (
                          <span className="absolute inset-0 flex items-center justify-center font-display text-4xl text-b2b-pink/40">
                            {event.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold">
                          <Link href={`/events/${event.id}`} className="hover:underline">
                            {event.name}
                          </Link>
                          {event.tag && (
                            <span className="ml-2 rounded-full bg-b2b-purple/10 px-2 py-0.5 text-xs text-b2b-purple">
                              {event.tag}
                            </span>
                          )}
                        </p>
                        <p className="text-sm text-b2b-ink/50">
                          {formatEventDate(event)} · {event.isOnline ? "Online" : event.location}
                          {miles !== null && <> · {miles < 1 ? "<1" : Math.round(miles)} miles away</>}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {currentUser?.isAdmin && (
                        <Link href={`/events/${event.id}/edit`} aria-label="Edit" className="text-b2b-purple hover:text-b2b-purple-dark">
                          <EditIcon className="h-4 w-4" />
                        </Link>
                      )}
                      <PinButton endpoint={`/api/events/${event.id}/pin`} initialPinned={pinned} />
                    </div>
                  </div>
                  {event.description && (
                    <p className="mt-2.5 line-clamp-2 text-sm text-b2b-ink/70">{event.description}</p>
                  )}
                  {tab === "past" ? (
                    <div className="mt-3 flex gap-4 text-xs font-medium text-b2b-ink/60">
                      {isParticipating && <span>✓ You participated</span>}
                      {isInterested && <span>☆ You were interested</span>}
                    </div>
                  ) : (
                    <div className="mt-3">
                      <EventEngagementButtons
                        eventId={event.id}
                        initialParticipating={isParticipating}
                        initialInterested={isInterested}
                        isCompetition={isCompetitionEvent(event)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </main>
  );
}
