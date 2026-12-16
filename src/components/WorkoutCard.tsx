import Image from "next/image";
import Link from "next/link";
import { WORKOUT_INTENSITY_BADGE_CLASSES, WORKOUT_INTENSITY_LABELS } from "@/lib/labels";
import type { WorkoutIntensityOption, WorkoutUnitOption } from "@/lib/validation";
import { DeleteWorkoutButton } from "./DeleteWorkoutButton";
import { PinButton } from "./PinButton";
import { ShareWorkoutButton } from "./ShareWorkoutButton";
import { WorkoutDescriptionToggle } from "./WorkoutDescriptionToggle";
import { formatDate } from "@/lib/dates";
import { EditIcon } from "./EditIcon";

type WorkoutCardData = {
  id: string;
  wodName: string;
  score: string | null;
  rounds: number | null;
  reps: number | null;
  unit: WorkoutUnitOption;
  intensity: WorkoutIntensityOption;
  description: string | null;
  notes: string | null;
  photo: string | null;
  video: string | null;
  videoThumbnail: string | null;
  isPb: boolean;
  sharedToFeed: boolean;
  pinned?: boolean;
  createdAt: Date;
  partners?: { id: string; name: string }[];
};

export function WorkoutCard({
  workout,
  showDelete = false,
  showPin = false,
}: {
  workout: WorkoutCardData;
  showDelete?: boolean;
  showPin?: boolean;
}) {
  return (
    <div className="border-b-2 border-b2b-purple/10 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-b2b-ink">
          Posted{" "}
          <span className="font-display text-2xl text-b2b-pink-dark">
            {workout.unit === "ROUNDS_REPS" ? `${workout.rounds}+${workout.reps}` : workout.score}
          </span>{" "}
          for <span className="font-semibold uppercase tracking-wide">{workout.wodName}</span>
        </p>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${WORKOUT_INTENSITY_BADGE_CLASSES[workout.intensity]}`}
        >
          {WORKOUT_INTENSITY_LABELS[workout.intensity]}
        </span>
        {workout.isPb && (
          <span className="text-sm font-semibold text-yellow-600" title="Personal best">
            ★ PB
          </span>
        )}
      </div>

      {workout.description && <WorkoutDescriptionToggle description={workout.description} />}
      {workout.notes && <p className="mt-2 text-sm text-b2b-ink/80">{workout.notes}</p>}

      {workout.partners && workout.partners.length > 0 && (
        <p className="mt-2 text-xs text-b2b-ink/50">
          With{" "}
          {workout.partners.map((p, i) => (
            <span key={p.id}>
              {i > 0 && (i === workout.partners!.length - 1 ? " and " : ", ")}
              <Link href={`/profile/${p.id}`} className="font-medium text-b2b-pink hover:underline">
                {p.name}
              </Link>
            </span>
          ))}
        </p>
      )}

      {workout.photo && (
        <Image
          src={workout.photo}
          alt={`${workout.wodName} photo`}
          width={200}
          height={200}
          className="mt-2 rounded object-cover"
        />
      )}

      {workout.video && (
        <video
          controls
          poster={workout.videoThumbnail ?? undefined}
          preload="metadata"
          // Sized to the video's own aspect ratio (not forced full-width) so
          // a vertical phone recording doesn't get letterboxed with black
          // bars either side — see PostCard.tsx for the same fix.
          className="mx-auto mt-2 block max-h-[28rem] w-auto max-w-full rounded"
        >
          <source src={workout.video} />
        </video>
      )}

      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-b2b-ink/40">
          {workout.sharedToFeed ? <span className="text-b2b-pink">Shared to feed</span> : "Private"} ·{" "}
          {formatDate(workout.createdAt)}
        </span>
        <div className="flex items-center gap-3">
          {showPin && (
            <PinButton endpoint={`/api/workouts/${workout.id}/pin`} initialPinned={workout.pinned ?? false} />
          )}
          <ShareWorkoutButton
            workoutId={workout.id}
            wodName={workout.wodName}
            initialSharedToFeed={workout.sharedToFeed}
          />
          {showDelete && (
            <>
              <Link href={`/workouts/${workout.id}/edit`} aria-label="Edit" className="text-b2b-pink hover:text-b2b-pink-dark">
                <EditIcon className="h-3.5 w-3.5" />
              </Link>
              <DeleteWorkoutButton id={workout.id} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
