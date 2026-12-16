"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  WORKOUT_INTENSITIES,
  WORKOUT_UNITS,
  type WorkoutIntensityOption,
  type WorkoutUnitOption,
} from "@/lib/validation";
import { WORKOUT_INTENSITY_LABELS, WORKOUT_UNIT_LABELS } from "@/lib/labels";
import { MAX_VIDEO_SECONDS } from "@/lib/media";
import { readVideoInfo } from "@/lib/readVideoInfo";
import {
  WOD_CATEGORY_LABELS,
  WOD_DATABASE,
  WOD_DATABASE_BY_NAME,
  formatWodDetails,
  type NamedWorkout,
} from "@/lib/wodDatabase";
import { Avatar } from "@/components/Avatar";
import { ShareSheet } from "@/components/share/ShareSheet";
import type { GymWodWeek } from "@/lib/gymSuggestion";
import { useVisualViewportBox } from "@/lib/useVisualViewportBox";

type Attachment = { kind: "photo" | "video"; file: File; thumbnail?: Blob | null };
type UserOption = { id: string; name: string; photo: string | null };

const MAX_WORKOUT_PARTNERS = 10;

const pad2 = (v: string) => (v || "0").padStart(2, "0");

/** "12:34" or "1:02:34" -> [hh, mm, ss], defaulting missing parts to "". */
function splitTime(raw: string): [string, string, string] {
  const parts = raw.split(":");
  if (parts.length >= 3) return [parts[0], parts[1], parts[2]];
  if (parts.length === 2) return ["", parts[0], parts[1]];
  return ["", "", ""];
}

type Initial = {
  wodName: string;
  score: string | null;
  rounds: number | null;
  reps: number | null;
  unit: WorkoutUnitOption | "";
  intensity: WorkoutIntensityOption | "";
  description: string;
  notes: string;
  isPb: boolean;
  sharedToFeed: boolean;
  photo: string | null;
  video: string | null;
  videoThumbnail: string | null;
  partners: UserOption[];
};

const BLANK_INITIAL: Initial = {
  wodName: "",
  score: "",
  rounds: null,
  reps: null,
  unit: "",
  intensity: "",
  description: "",
  notes: "",
  isPb: false,
  sharedToFeed: true,
  photo: null,
  video: null,
  videoThumbnail: null,
  partners: [],
};

/**
 * Used both to log a new workout and to edit an existing one — pass
 * workoutId + initial to edit. `gymWodWeek` (new-workout page only — see
 * getGymWodWeek) offers the last week's already-logged WODs, at your own
 * gym or any other, as a one-tap fill, so logging late or copying a WOD
 * someone else's box did doesn't mean retyping it. Hidden whenever `initial`
 * already has a WOD name — e.g. arriving via a feed post's "Log this WOD"
 * link, which has already picked one.
 */
export function WorkoutForm({
  workoutId,
  initial,
  gymWodWeek = null,
  prefillWod = null,
}: {
  workoutId?: string;
  initial?: Initial;
  gymWodWeek?: GymWodWeek | null;
  /** New-workout page only, arriving via a feed post's "Log this WOD" link — fills the name/description, leaving everything else (score, intensity...) for the athlete to fill in themselves. Ignored once `initial` is set (editing). */
  prefillWod?: { wodName: string; description: string } | null;
}) {
  const router = useRouter();
  const isEditing = Boolean(workoutId);
  const start = initial ?? (prefillWod ? { ...BLANK_INITIAL, ...prefillWod } : BLANK_INITIAL);
  const [suggestionVisible, setSuggestionVisible] = useState(!!gymWodWeek && !isEditing && !start.wodName);
  const [selectedGymKey, setSelectedGymKey] = useState(gymWodWeek?.myGymKey ?? gymWodWeek?.gyms[0]?.key ?? null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [gymSearchOpen, setGymSearchOpen] = useState(false);
  const gymSearchViewport = useVisualViewportBox(gymSearchOpen);
  const [gymQuery, setGymQuery] = useState("");

  const selectedGym = gymWodWeek?.gyms.find((g) => g.key === selectedGymKey) ?? gymWodWeek?.gyms[0] ?? null;
  // With no day explicitly picked, default to the most recent day this gym
  // actually has something logged (same as before every gym always had a
  // full week of days, empty ones included) rather than literally "Today",
  // which might have nothing logged yet even when yesterday did.
  const selectedDay = selectedDayKey
    ? (selectedGym?.days.find((d) => d.key === selectedDayKey) ?? null)
    : (selectedGym?.days.find((d) => d.wodName) ?? selectedGym?.days[0] ?? null);

  const filteredGyms =
    gymWodWeek?.gyms.filter((g) => g.name.toLowerCase().includes(gymQuery.trim().toLowerCase())) ?? [];

  const initialTime = start.unit === "TIME" ? splitTime(start.score ?? "") : ["", "", ""];

  const [wodName, setWodName] = useState(start.wodName);
  const [score, setScore] = useState(start.unit === "ROUNDS_REPS" || start.unit === "TIME" ? "" : (start.score ?? ""));
  const [rounds, setRounds] = useState(start.rounds != null ? String(start.rounds) : "");
  const [reps, setReps] = useState(start.reps != null ? String(start.reps) : "");
  const [timeHours, setTimeHours] = useState(initialTime[0]);
  const [timeMinutes, setTimeMinutes] = useState(initialTime[1]);
  const [timeSeconds, setTimeSeconds] = useState(initialTime[2]);
  const [unit, setUnit] = useState<WorkoutUnitOption | "">(start.unit);
  const [intensity, setIntensity] = useState<WorkoutIntensityOption | "">(start.intensity);
  const [description, setDescription] = useState(start.description);
  const [notes, setNotes] = useState(start.notes);
  const [isPb, setIsPb] = useState(start.isPb);
  const [sharedToFeed, setSharedToFeed] = useState(start.sharedToFeed);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [existingPhoto] = useState(start.photo);
  const [existingVideo] = useState(start.video);
  const [existingVideoThumbnail] = useState(start.videoThumbnail);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const [partners, setPartners] = useState<UserOption[]>(start.partners);
  const [partnerQuery, setPartnerQuery] = useState("");
  const [partnerResults, setPartnerResults] = useState<UserOption[]>([]);
  const partnerRequestId = useRef(0);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // Set once a brand-new workout saves successfully — opens the same
  // destination/format share flow as tapping the Share icon on an already-
  // logged workout later (see ShareWorkoutButton), just surfaced right
  // away so logging a workout always asks where (or whether) to share it,
  // instead of deciding that upfront via a plain checkbox. Editing an
  // existing workout keeps today's simple "Share to feed" checkbox below —
  // this is only for the moment a workout is first logged.
  const [newWorkout, setNewWorkout] = useState<{ id: string; wodName: string } | null>(null);

  // The error message (e.g. "Select Rx or Scaled") renders at the very top
  // of this long, full-page form — invisible with no indication anything
  // went wrong if the submit button (and whatever field was actually
  // missing) are further down the page than the user has scrolled.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  async function handlePartnerQueryChange(value: string) {
    setPartnerQuery(value);
    if (!value.trim()) {
      setPartnerResults([]);
      return;
    }
    const thisRequest = ++partnerRequestId.current;
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(value.trim())}`);
    if (thisRequest !== partnerRequestId.current) return;
    if (res.ok) {
      const body = await res.json();
      setPartnerResults((body.users ?? []).filter((u: UserOption) => !partners.some((p) => p.id === u.id)));
    }
  }

  function addPartner(user: UserOption) {
    setPartners((prev) =>
      prev.length >= MAX_WORKOUT_PARTNERS || prev.some((p) => p.id === user.id) ? prev : [...prev, user]
    );
    setPartnerQuery("");
    setPartnerResults([]);
  }

  function removePartner(userId: string) {
    setPartners((prev) => prev.filter((p) => p.id !== userId));
  }

  // Tracks the last text this form itself wrote into the workout
  // description, so switching to a different matched WOD keeps updating it —
  // but the moment the athlete edits that text (or writes their own from
  // scratch), it stops being touched automatically.
  const [autoFilledDescription, setAutoFilledDescription] = useState<string | null>(null);

  const matchedWod = WOD_DATABASE_BY_NAME.get(wodName.trim().toLowerCase()) ?? null;

  function fillDescriptionFromWod(match: NamedWorkout) {
    const details = formatWodDetails(match);
    setDescription(details);
    setAutoFilledDescription(details);
  }

  function handleWodNameChange(value: string) {
    setWodName(value);
    setSuggestionVisible(false);
    const match = WOD_DATABASE_BY_NAME.get(value.trim().toLowerCase());
    if (match && (!description.trim() || description === autoFilledDescription)) {
      fillDescriptionFromWod(match);
    }
  }

  function applyGymSuggestion() {
    if (!selectedDay?.wodName) return;
    setWodName(selectedDay.wodName);
    setDescription(selectedDay.description ?? "");
    setAutoFilledDescription(selectedDay.description ?? "");
    setSuggestionVisible(false);
  }

  async function handleFileChange(kind: "photo" | "video", e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;

    let thumbnail: Blob | null | undefined;
    if (kind === "video") {
      try {
        const info = await readVideoInfo(file);
        if (info.duration > MAX_VIDEO_SECONDS + 0.5) {
          setError(
            `Videos must be ${MAX_VIDEO_SECONDS} seconds or under (this one is ${Math.round(info.duration)}s)`
          );
          return;
        }
        thumbnail = info.thumbnail;
      } catch {
        // Can't preview the duration client-side — let the server be the
        // authority rather than blocking the attach here.
      }
    }

    setError(null);
    setAttachment({ kind, file, thumbnail });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const formData = new FormData();

    formData.set("wodName", wodName);
    if (unit === "ROUNDS_REPS") {
      formData.set("rounds", rounds);
      formData.set("reps", reps);
    } else if (unit === "TIME") {
      formData.set("score", `${pad2(timeHours)}:${pad2(timeMinutes)}:${pad2(timeSeconds)}`);
    } else {
      formData.set("score", score);
    }
    formData.set("unit", unit);
    formData.set("intensity", intensity);
    formData.set("description", description);
    formData.set("notes", notes);
    if (isPb) formData.set("isPb", "on");
    // Only meaningful on an edit — a brand-new workout decides this through
    // the ShareSheet prompt below instead (see newWorkout), not a checkbox
    // ticked before the workout even exists yet.
    if (isEditing && sharedToFeed) formData.set("sharedToFeed", "on");
    partners.forEach((p) => formData.append("partnerUserIds", p.id));
    if (attachment) {
      formData.set(attachment.kind, attachment.file);
      if (attachment.kind === "video" && attachment.thumbnail) {
        formData.set("videoThumbnail", attachment.thumbnail, "thumbnail.jpg");
      }
    }

    const res = await fetch(isEditing ? `/api/workouts/${workoutId}` : "/api/workouts", {
      method: isEditing ? "PATCH" : "POST",
      body: formData,
    });

    setSubmitting(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Something went wrong. Please try again.");
      return;
    }

    if (isEditing) {
      router.push("/workouts");
      router.refresh();
      return;
    }

    const body = await res.json().catch(() => ({}));
    setNewWorkout({ id: body.id, wodName });
  }

  return (
    <>
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {error && (
        <p ref={errorRef} className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {suggestionVisible && gymWodWeek && selectedGym && selectedDay && (
        <div className="rounded-lg border border-b2b-pink/30 bg-b2b-pink/5 p-3">
          <div className="flex flex-col gap-0.5">
            {/* On its own line, not sharing a row with "Change gym" — fighting
                for horizontal space with a sibling button is what pushed
                "this week" onto its own orphaned line on narrow screens. */}
            <p className="text-sm font-medium text-b2b-ink">WODs logged at {selectedGym.name} this week</p>
            {gymWodWeek.gyms.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setGymSearchOpen(true);
                  setGymQuery("");
                }}
                className="self-start text-xs font-semibold text-b2b-pink hover:underline"
              >
                Change gym
              </button>
            )}
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {selectedGym.days.map((day) => (
              <button
                key={day.key}
                type="button"
                onClick={() => setSelectedDayKey(day.key)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
                  day.key === selectedDay.key ? "bg-b2b-pink text-white" : "bg-b2b-card text-b2b-ink"
                }`}
              >
                {day.label}
              </button>
            ))}
          </div>

          {selectedDay.wodName ? (
            <p className="mt-2 rounded-lg bg-b2b-card px-3 py-2 text-sm text-b2b-ink/70">
              <span className="font-medium text-b2b-ink">{selectedDay.wodName}</span>
              {selectedDay.description && ` — ${selectedDay.description}`}
            </p>
          ) : (
            <p className="mt-2 rounded-lg bg-b2b-card px-3 py-2 text-sm italic text-b2b-ink/40">Nothing logged</p>
          )}

          <div className="mt-2 flex items-center gap-3">
            {selectedDay.wodName && (
              <button
                type="button"
                onClick={applyGymSuggestion}
                className="rounded-full bg-b2b-pink px-3 py-1.5 text-xs font-semibold text-white hover:bg-b2b-pink-dark"
              >
                Use this — just add my score
              </button>
            )}
            <button
              type="button"
              onClick={() => setSuggestionVisible(false)}
              className="text-xs text-b2b-ink/50 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {gymSearchOpen && gymWodWeek && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"
          style={gymSearchViewport ? { top: gymSearchViewport.top, height: gymSearchViewport.height } : undefined}
          onClick={() => setGymSearchOpen(false)}
        >
          <div
            // Always a centered, edge-padded dialog — never a bottom sheet —
            // on every screen size, not just above a breakpoint.
            className="flex max-h-[70vh] w-full max-w-sm flex-col gap-2 rounded-2xl bg-b2b-card p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="font-semibold text-b2b-ink">Change gym</p>
            <input
              type="text"
              autoFocus
              value={gymQuery}
              onChange={(e) => setGymQuery(e.target.value)}
              placeholder="Search gyms..."
              // text-base (16px), not text-sm — iOS Safari auto-zooms the
              // whole page on focusing any input under 16px, which with
              // autoFocus firing the instant this popover opens looked like
              // the app itself blowing up to a huge, frozen, wider-than-
              // screen state.
              className="w-full rounded border border-gray-300 px-3 py-2 text-base focus:border-b2b-pink focus:outline-none"
            />
            <div className="min-h-0 flex-1 overflow-y-auto">
              {filteredGyms.length === 0 && (
                <p className="px-1 py-2 text-sm text-b2b-ink/40">No gyms match &ldquo;{gymQuery}&rdquo;</p>
              )}
              {filteredGyms.map((gym) => (
                <button
                  key={gym.key}
                  type="button"
                  onClick={() => {
                    setSelectedGymKey(gym.key);
                    setSelectedDayKey(null);
                    setGymSearchOpen(false);
                  }}
                  className={`flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm ${
                    gym.key === selectedGym?.key ? "bg-b2b-pink/10 font-semibold text-b2b-pink" : "text-b2b-ink hover:bg-b2b-bg"
                  }`}
                >
                  {gym.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setGymSearchOpen(false)}
              className="mt-1 rounded-full bg-b2b-ink px-4 py-2.5 text-center text-sm font-semibold text-b2b-bg"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div>
        <label htmlFor="wodName" className="block text-sm font-medium">
          WOD name
        </label>
        <input
          id="wodName"
          type="text"
          required
          list="wodNameSuggestions"
          placeholder="Fran, Grace, or a custom name"
          value={wodName}
          onChange={(e) => handleWodNameChange(e.target.value)}
          className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-b2b-pink focus:outline-none"
        />
        <datalist id="wodNameSuggestions">
          {WOD_DATABASE.map((w) => (
            <option key={w.name} value={w.name} />
          ))}
        </datalist>
        {matchedWod && (
          <p className="mt-1 text-xs text-b2b-ink/40">
            Matched {WOD_CATEGORY_LABELS[matchedWod.category]} — details added to the workout description below.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="score" className="block text-sm font-medium">
            Score
          </label>
          {unit === "ROUNDS_REPS" ? (
            <div className="mt-1 flex items-center gap-2">
              <input
                id="score"
                type="number"
                min={0}
                required
                placeholder="Rounds"
                value={rounds}
                onChange={(e) => setRounds(e.target.value)}
                className="w-full rounded border border-gray-300 px-3 py-2 focus:border-b2b-pink focus:outline-none"
              />
              <span className="text-b2b-ink/40">+</span>
              <input
                type="number"
                min={0}
                required
                placeholder="Reps"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                className="w-full rounded border border-gray-300 px-3 py-2 focus:border-b2b-pink focus:outline-none"
              />
            </div>
          ) : unit === "TIME" ? (
            <div className="mt-1 flex items-center gap-1">
              <input
                id="score"
                type="number"
                min={0}
                placeholder="HH"
                value={timeHours}
                onChange={(e) => setTimeHours(e.target.value)}
                className="w-full min-w-0 rounded border border-gray-300 px-2 py-2 text-center focus:border-b2b-pink focus:outline-none"
              />
              <span className="text-b2b-ink/40">:</span>
              <input
                type="number"
                min={0}
                max={59}
                required
                placeholder="MM"
                value={timeMinutes}
                onChange={(e) => setTimeMinutes(e.target.value)}
                className="w-full min-w-0 rounded border border-gray-300 px-2 py-2 text-center focus:border-b2b-pink focus:outline-none"
              />
              <span className="text-b2b-ink/40">:</span>
              <input
                type="number"
                min={0}
                max={59}
                required
                placeholder="SS"
                value={timeSeconds}
                onChange={(e) => setTimeSeconds(e.target.value)}
                className="w-full min-w-0 rounded border border-gray-300 px-2 py-2 text-center focus:border-b2b-pink focus:outline-none"
              />
            </div>
          ) : (
            <input
              id="score"
              type="text"
              required
              placeholder='e.g. "150" or "225 lb"'
              value={score}
              onChange={(e) => setScore(e.target.value)}
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-b2b-pink focus:outline-none"
            />
          )}
        </div>

        <div>
          <label htmlFor="unit" className="block text-sm font-medium">
            Unit
          </label>
          <select
            id="unit"
            required
            value={unit}
            onChange={(e) => setUnit(e.target.value as WorkoutUnitOption)}
            className="mt-1 w-full rounded border border-gray-300 bg-b2b-card px-3 py-2 focus:border-b2b-pink focus:outline-none"
          >
            <option value="" disabled>
              Select a unit
            </option>
            {WORKOUT_UNITS.map((u) => (
              <option key={u} value={u}>
                {WORKOUT_UNIT_LABELS[u]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <span className="block text-sm font-medium">Rx or Scaled</span>
        <div className="mt-2 flex gap-4">
          {WORKOUT_INTENSITIES.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="intensity"
                checked={intensity === option}
                onChange={() => setIntensity(option)}
              />
              {WORKOUT_INTENSITY_LABELS[option]}
            </label>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="description" className="block text-sm font-medium">
            Workout description
          </label>
          {matchedWod && (
            <button
              type="button"
              onClick={() => fillDescriptionFromWod(matchedWod)}
              className="text-xs text-b2b-pink hover:underline"
            >
              Fill from database
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-b2b-ink/40">
          The WOD's standard details (movements, reps, load) — filled in automatically for a matched benchmark, or write your own.
        </p>
        <textarea
          id="description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-b2b-pink focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="notes" className="block text-sm font-medium">
          Notes
        </label>
        <p className="mt-1 text-xs text-b2b-ink/40">How it felt, scaling choices, anything else worth remembering.</p>
        <textarea
          id="notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-b2b-pink focus:outline-none"
        />
      </div>

      <div>
        <span className="block text-sm font-medium">Photo or video</span>

        {!attachment && existingPhoto && (
          <Image
            src={existingPhoto}
            alt="Current workout photo"
            width={100}
            height={100}
            className="mt-2 rounded object-cover"
          />
        )}
        {!attachment && existingVideo && (
          <video
            src={existingVideo}
            controls
            poster={existingVideoThumbnail ?? undefined}
            preload="metadata"
            className="mt-2 max-h-40 rounded bg-black"
          />
        )}

        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => handleFileChange("photo", e)}
          className="hidden"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/quicktime"
          onChange={(e) => handleFileChange("video", e)}
          className="hidden"
        />

        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
              attachment?.kind === "photo"
                ? "border-b2b-pink bg-b2b-pink/10 text-b2b-pink"
                : "border-b2b-purple/20 text-b2b-ink/60 hover:border-b2b-pink hover:text-b2b-pink"
            }`}
          >
            📷 Photo
          </button>
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
              attachment?.kind === "video"
                ? "border-b2b-pink bg-b2b-pink/10 text-b2b-pink"
                : "border-b2b-purple/20 text-b2b-ink/60 hover:border-b2b-pink hover:text-b2b-pink"
            }`}
          >
            🎥 Video
          </button>
        </div>

        {attachment && (
          <div className="mt-3 flex items-center justify-between rounded border border-b2b-purple/10 bg-b2b-bg px-3 py-2 text-sm text-b2b-ink/60">
            <span className="truncate">{attachment.file.name}</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label="Remove attachment"
              className="ml-2 text-lg leading-none text-b2b-ink/40 hover:text-b2b-ink"
            >
              ×
            </button>
          </div>
        )}

        {isEditing && (
          <p className="mt-1 text-xs text-b2b-ink/40">Choose a photo or video to replace the current one.</p>
        )}
      </div>

      <div>
        <span className="block text-sm font-medium">Workout partners</span>
        <p className="mt-0.5 text-xs text-b2b-ink/40">
          Tag who you trained with — they'll be notified and shown on this workout.
        </p>

        {partners.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {partners.map((p) => (
              <span
                key={p.id}
                className="flex items-center gap-1.5 rounded-full bg-b2b-purple/10 py-1 pl-1.5 pr-2 text-sm text-b2b-purple"
              >
                <Avatar photo={p.photo} name={p.name} size={20} />
                {p.name}
                <button
                  type="button"
                  onClick={() => removePartner(p.id)}
                  aria-label={`Remove ${p.name}`}
                  className="text-b2b-purple/60 hover:text-b2b-purple"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="relative mt-2">
          <input
            type="text"
            value={partnerQuery}
            onChange={(e) => handlePartnerQueryChange(e.target.value)}
            placeholder="Search partners by name..."
            disabled={partners.length >= MAX_WORKOUT_PARTNERS}
            className="w-full rounded border border-gray-300 px-3 py-2 text-base focus:border-b2b-pink focus:outline-none disabled:opacity-50"
          />
          {partnerResults.length > 0 && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded border border-gray-200 bg-b2b-card shadow-lg">
              {partnerResults.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => addPartner(user)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-b2b-bg"
                >
                  <Avatar photo={user.photo} name={user.name} size={24} />
                  {user.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isPb} onChange={(e) => setIsPb(e.target.checked)} />
        This was a PB
      </label>

      {isEditing && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={sharedToFeed}
            onChange={(e) => setSharedToFeed(e.target.checked)}
          />
          Share to feed
        </label>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-b2b-pink px-4 py-2 font-medium text-white hover:bg-b2b-pink-dark disabled:opacity-50"
      >
        {submitting ? "Saving..." : isEditing ? "Save changes" : "Log workout"}
      </button>
    </form>

    {newWorkout && (
      <ShareSheet
        target={{
          kind: "workout",
          workoutId: newWorkout.id,
          wodName: newWorkout.wodName,
          sharedToFeed: false,
          onSharedToFeed: () => {},
        }}
        onClose={() => {
          router.push("/workouts");
          router.refresh();
        }}
      />
    )}
    </>
  );
}
