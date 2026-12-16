import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NavBar } from "@/components/NavBar";
import { Avatar } from "@/components/Avatar";
import { TeamResultRow } from "@/components/TeamResultRow";
import { ShareResultButton } from "@/components/ShareResultButton";
import { DeleteMyResultButton } from "@/components/DeleteMyResultButton";
import { CaptainRemoveDuplicateButton } from "@/components/CaptainRemoveDuplicateButton";
import { LogResultButton } from "@/components/LogResultButton";
import { assertEventVisible } from "@/lib/eventVisibility";
import { ordinal, placeMedal, resultHeadline } from "@/lib/eventResults";

export default async function EventResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const { id: eventId } = await params;
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      name: true,
      isPrivate: true,
      status: true,
      createdById: true,
      submittedById: true,
      date: true,
      endDate: true,
    },
  });
  if (!event) notFound();
  if (!(await assertEventVisible(event, session.user.id))) notFound();

  const results = await prisma.eventResult.findMany({
    where: { eventId },
    select: {
      id: true,
      userId: true,
      teamId: true,
      placementType: true,
      place: true,
      totalCompetitors: true,
      division: true,
      user: { select: { id: true, name: true, photo: true } },
      team: {
        select: {
          id: true,
          name: true,
          createdById: true,
          members: { select: { user: { select: { id: true, name: true, photo: true } } } },
          // Invited but not yet accepted — shown in the roster popout too
          // (greyed out), so the team's intended full lineup is visible
          // right away rather than only once everyone's confirmed.
          joinRequests: {
            where: { kind: "INVITE", status: "PENDING" },
            select: { user: { select: { id: true, name: true, photo: true } } },
          },
        },
      },
    },
  });

  // Whether a result is a team's or an individual's is read straight off its
  // own teamId, never the event's own teamFormat field — that's often unset
  // on a curated/legacy event even when the result really was logged through
  // the team flow, and gating on it showed every member of a team as their
  // own separately-ranked row instead of one row for the team. Rows sharing
  // a teamId collapse into a single team row (first one encountered carries
  // the shared placement, since every member's row has the same data).
  type DisplayRow =
    | {
        kind: "team";
        place: number | null;
        placementType: "EXACT" | "COMPLETED";
        teamId: string;
        teamName: string;
        createdById: string;
        members: { id: string; name: string; photo: string | null }[];
        pendingMembers: { id: string; name: string; photo: string | null }[];
        division: string | null;
        // Any one of the team's own per-member EventResult rows — they all
        // carry the same placement, so the first one encountered works fine
        // as "the" result to render/share for this team (see ShareResultButton).
        resultId: string;
        // The viewer's OWN row within this team, if they're a member who's
        // logged one — every member has their own independent EventResult
        // row (see the DELETE route's own doc comment), so this is never the
        // same id as resultId above unless the viewer happens to be whoever
        // that was. Null hides the delete option for a non-member viewer.
        viewerResultId: string | null;
      }
    | {
        kind: "solo";
        place: number | null;
        placementType: "EXACT" | "COMPLETED";
        resultId: string;
        userId: string;
        name: string;
        photo: string | null;
        // Set when this is someone else's solo claim sitting at the same
        // place a team the viewer created already holds — a likely leftover
        // from before they joined the team. Lets the viewer clear it up
        // themselves instead of asking me to edit the database by hand.
        conflictingTeamName: string | null;
      };

  // Each team member logs their own independent EventResult row sharing the
  // team's placement (see the DELETE route's own doc comment) — find the
  // viewer's own one, if any, before collapsing every member's row down to a
  // single display row per team below.
  const viewerTeamResultIds = new Map<string, string>();
  for (const r of results) {
    if (r.teamId && r.userId === session.user.id) viewerTeamResultIds.set(r.teamId, r.id);
  }

  const seenTeamIds = new Set<string>();
  const displayRows: DisplayRow[] = [];
  for (const r of results) {
    if (r.team && r.teamId) {
      if (seenTeamIds.has(r.teamId)) continue;
      seenTeamIds.add(r.teamId);
      displayRows.push({
        kind: "team",
        place: r.place,
        placementType: r.placementType,
        teamId: r.teamId,
        teamName: r.team.name,
        createdById: r.team.createdById,
        members: r.team.members.map((m) => m.user),
        pendingMembers: r.team.joinRequests.map((jr) => jr.user),
        division: r.division,
        resultId: r.id,
        viewerResultId: viewerTeamResultIds.get(r.teamId) ?? null,
      });
    } else {
      displayRows.push({
        kind: "solo",
        place: r.place,
        placementType: r.placementType,
        resultId: r.id,
        userId: r.userId,
        name: r.user.name,
        photo: r.user.photo,
        conflictingTeamName: null,
      });
    }
  }

  // Flag a solo result as a likely leftover duplicate when it sits at the
  // exact place a team the viewer created already holds for this event —
  // the Fortior-4-with-Georgia case, where she had her own solo entry from
  // before being added to the team. Scoped to the viewer's own teams only.
  const placesHeldByViewerTeams = new Map<number, string>();
  for (const row of displayRows) {
    if (row.kind === "team" && row.createdById === session.user.id && row.place != null) {
      placesHeldByViewerTeams.set(row.place, row.teamName);
    }
  }
  for (const row of displayRows) {
    if (row.kind === "solo" && row.userId !== session.user.id && row.place != null) {
      row.conflictingTeamName = placesHeldByViewerTeams.get(row.place) ?? null;
    }
  }

  // The field size — "11 of 16" — isn't stored on the event itself, only on
  // whoever's logged an exact placement; take the largest one anyone's
  // entered as the best available guess at how many places exist in total.
  const fieldSize = results.reduce<number | null>((max, r) => {
    if (r.placementType !== "EXACT" || r.totalCompetitors == null) return max;
    return max == null ? r.totalCompetitors : Math.max(max, r.totalCompetitors);
  }, null);

  const byPlace = new Map<number, DisplayRow[]>();
  const completedRows: DisplayRow[] = [];
  for (const row of displayRows) {
    if (row.place != null) {
      const existing = byPlace.get(row.place);
      if (existing) existing.push(row);
      else byPlace.set(row.place, [row]);
    } else {
      completedRows.push(row);
    }
  }

  // Every place from 1 up to the known field size gets a slot — logged or
  // not — rather than only ever listing the rows someone's actually filled
  // in, so e.g. "11th of 16" reads as 11th on a board that visibly has 16
  // places, with the other 15 shown as still open, instead of silently
  // becoming "1st of however many people happened to log something."
  type RankedItem = { rank: number; row: DisplayRow } | { rank: number; placeholder: true };
  const rankedItems: RankedItem[] = [];
  if (fieldSize != null) {
    for (let place = 1; place <= fieldSize; place++) {
      const rows = byPlace.get(place);
      if (rows && rows.length > 0) {
        for (const row of rows) rankedItems.push({ rank: place, row });
      } else {
        rankedItems.push({ rank: place, placeholder: true });
      }
    }
  } else {
    // No one's given a field size yet — fall back to just listing whatever
    // exact placements exist, numbered by their own place value.
    for (const [place, rows] of [...byPlace.entries()].sort((a, b) => a[0] - b[0])) {
      for (const row of rows) rankedItems.push({ rank: place, row });
    }
  }
  // "Just mark Completed" entries have no place to slot in anywhere, so they
  // continue the numbering after every known/placeholder slot.
  completedRows.forEach((row, i) => {
    rankedItems.push({ rank: (fieldSize ?? rankedItems.length) + i + 1, row });
  });

  const loggedCount = displayRows.length;

  const hasEnded = event.endDate ? event.endDate < new Date() : event.date < new Date();
  const viewerHasLoggedResult = results.some((r) => r.userId === session.user.id);
  const showLogResultButton = hasEnded && !viewerHasLoggedResult;

  return (
    <main className="mx-auto min-h-[calc(100vh-env(safe-area-inset-top))] max-w-2xl bg-b2b-bg px-4 pt-8 pb-28">
      <NavBar title="Results" back={{ href: `/events/${event.id}`, label: `Back to ${event.name}` }} surface="bg" />

      <p className="mt-4 text-xs text-b2b-ink/50">
        {event.name} · {loggedCount} of {fieldSize ?? loggedCount} logged
      </p>

      {showLogResultButton && (
        <div className="mt-3">
          <LogResultButton eventId={event.id} />
        </div>
      )}

      <div className="mt-4 flex flex-col gap-1.5">
        {rankedItems.length === 0 ? (
          <p className="py-6 text-center text-b2b-ink/40">No results logged yet.</p>
        ) : (
          rankedItems.map((item) => {
            if ("placeholder" in item) {
              return (
                <div
                  key={`placeholder-${item.rank}`}
                  className="flex items-center gap-2.5 rounded-xl border border-dashed border-b2b-ink/15 px-3 py-2"
                >
                  <span className="w-6 text-center text-sm font-semibold text-b2b-ink/30">{item.rank}</span>
                  <span className="flex-1 text-xs text-b2b-ink/35">Not logged yet</span>
                </div>
              );
            }
            const { rank, row: r } = item;
            if (r.kind === "team") {
              return (
                <TeamResultRow
                  key={r.teamId}
                  rank={rank}
                  teamName={r.teamName}
                  members={r.members}
                  pendingMembers={r.pendingMembers}
                  placementLabel={r.division ?? "—"}
                  resultHeadline={resultHeadline(r)}
                  resultId={r.resultId}
                  viewerResultId={r.viewerResultId}
                />
              );
            }
            const medal = placeMedal(r.place != null ? rank : null);
            return (
              <div
                key={r.resultId}
                className={`rounded-xl px-3 py-2.5 ${
                  r.conflictingTeamName
                    ? "border-[1.5px] border-red-400 bg-red-50"
                    : rank === 1
                      ? "border border-b2b-pink/35 bg-b2b-pink/10"
                      : "bg-b2b-card"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Link href={`/profile/${r.userId}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className={`w-6 text-center font-display text-xl ${rank === 1 ? "text-b2b-pink-dark" : "text-b2b-ink/40"}`}>
                      {rank}
                    </span>
                    <Avatar photo={r.photo} name={r.name} size={32} />
                    <span className={`flex-1 truncate text-sm ${rank === 1 ? "font-extrabold" : "font-semibold"} text-b2b-ink`}>
                      {r.name}
                    </span>
                  </Link>
                  {medal && <span className="text-sm">{medal}</span>}
                  <ShareResultButton resultId={r.resultId} />
                  {r.userId === session.user.id && <DeleteMyResultButton resultId={r.resultId} />}
                </div>
                {r.conflictingTeamName && (
                  <div className="mt-2">
                    <p className="text-[11px] leading-snug text-red-700">
                      ⚠️ Also claimed by <strong>{r.conflictingTeamName}</strong>, who hold {ordinal(rank)} as a
                      team. Looks like a leftover solo entry from before {r.name.split(" ")[0]} joined.
                    </p>
                    <CaptainRemoveDuplicateButton resultId={r.resultId} personName={r.name} teamName={r.conflictingTeamName} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}
