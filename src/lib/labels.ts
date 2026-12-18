import { PB_FIELDS } from "./validation";
import type {
  EventDivisionOption,
  EventGenderCategoryOption,
  EventKindOption,
  EventTeamFormatOption,
  GenderOption,
  LevelOption,
  LookingForOption,
  PbField,
  ReportReasonOption,
  ReportTargetTypeOption,
  TeammateDivisionOption,
  TeammateGenderOption,
  TeammateRequest,
  UserStatusOption,
  WorkoutIntensityOption,
  WorkoutUnitOption,
} from "./validation";

export const REPORT_REASON_LABELS: Record<ReportReasonOption, string> = {
  SPAM: "Spam or scam",
  HARASSMENT: "Harassment or bullying",
  HATE: "Hate speech or symbols",
  NUDITY: "Nudity or sexual content",
  VIOLENCE: "Violence or threats",
  SELF_HARM: "Self-harm or suicide",
  IMPERSONATION: "Pretending to be someone else",
  OTHER: "Something else",
};

export const REPORT_TARGET_LABELS: Record<ReportTargetTypeOption, string> = {
  USER: "profile",
  POST: "post",
  COMMENT: "comment",
  MESSAGE: "message",
  EVENT_NOTICE: "notice",
  EVENT_NOTICE_COMMENT: "comment",
  WORKOUT_COMMENT: "comment",
  PB_COMMENT: "comment",
  WALL_POST: "wall post",
  WALL_POST_COMMENT: "comment",
  CLIP: "clip",
  CLIP_COMMENT: "comment",
};

export const LEVEL_LABELS: Record<LevelOption, string> = {
  SCALED: "Scaled",
  INTERMEDIATE: "Intermediate",
  RX: "Rx",
};

// RX badges use the primary pink (gold) accent, Intermediate the secondary
// purple (charcoal), per the brand spec; Scaled has no accent assigned, so it
// stays neutral — all three keep a thin tonal border (the "Performance"
// direction's gold-bordered-pill look), and use theme tokens rather than
// literal grays so Scaled/age/relationship badges stay legible in dark mode
// too (a literal bg-gray-100 would otherwise read as a stray light patch).
export const LEVEL_BADGE_CLASSES: Record<LevelOption, string> = {
  SCALED: "bg-b2b-ink/5 text-b2b-ink/60 border border-b2b-ink/10",
  INTERMEDIATE: "bg-b2b-purple/10 text-b2b-purple border border-b2b-purple/25",
  RX: "bg-b2b-pink/10 text-b2b-pink border border-b2b-pink/30",
};

export const NEUTRAL_BADGE_CLASSES = "bg-b2b-ink/5 text-b2b-ink/60 border border-b2b-ink/10";

// A plain-text alternative to LEVEL_BADGE_CLASSES's pills — no background,
// border or padding — for spots where a level tag sits inline right next to
// someone's name (see LevelTags) rather than in its own labeled section
// (see ProfileDetails' "Ability" block, which keeps the full pill).
export const LEVEL_TEXT_CLASSES: Record<LevelOption, string> = {
  SCALED: "text-b2b-ink/45",
  INTERMEDIATE: "text-b2b-purple",
  RX: "text-b2b-pink",
};

export const USER_STATUS_LABELS: Record<UserStatusOption, string> = {
  FIGHTING_FIT: "Fighting fit",
  ADAPTING: "Adapting",
  INJURED: "Injured",
};

export const USER_STATUS_EMOJI: Record<UserStatusOption, string> = {
  FIGHTING_FIT: "💪",
  ADAPTING: "🔄",
  INJURED: "🤕",
};

export const USER_STATUS_BADGE_CLASSES: Record<UserStatusOption, string> = {
  FIGHTING_FIT: "bg-green-100 text-green-700 border-green-300",
  ADAPTING: "bg-amber-100 text-amber-700 border-amber-300",
  INJURED: "bg-red-100 text-red-700 border-red-300",
};

export const GENDER_LABELS: Record<GenderOption, string> = {
  MALE: "Male",
  FEMALE: "Female",
  PREFER_NOT_TO_DISCLOSE: "Prefer not to disclose",
};

export const LOOKING_FOR_LABELS: Record<LookingForOption, string> = {
  TEAM_MATES: "Team mates",
  FRIENDS: "Friends",
  DEEPER_CONNECTION: "Deeper connection",
};

export const EVENT_DIVISION_LABELS: Record<EventDivisionOption, string> = {
  SCALED: "Scaled",
  RX: "Rx",
  INTERMEDIATE: "Intermediate",
  NA: "N/A",
};

export const EVENT_TEAM_FORMAT_LABELS: Record<EventTeamFormatOption, string> = {
  SINGLES: "Singles",
  PAIRS: "Pairs",
  TEAMS: "Teams",
  NA: "N/A",
};

export const EVENT_GENDER_CATEGORY_LABELS: Record<EventGenderCategoryOption, string> = {
  MALE: "Male",
  FEMALE: "Female",
  MIXED: "Mixed",
  NA: "N/A",
};

// Shown on a user's own submission-status list (see Settings → Event submissions).
export const EVENT_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const EVENT_STATUS_BADGE_CLASSES: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-800",
  APPROVED: "bg-green-100 text-green-700",
  REJECTED: "bg-red-100 text-red-700",
};

export const EVENT_KIND_LABELS: Record<EventKindOption, string> = {
  COMPETITION: "Competition",
  SOCIAL: "Social",
  OTHER: "Other",
};

/**
 * Whether an event should get competition-only treatment (the teammate-tag
 * prompt on joining). A null eventKind means the event predates the
 * Competition/Social/Other split, back when every event already had the
 * division/team/gender fields a competition has — so it's treated as one.
 */
export function isCompetitionEvent(event: { eventKind: EventKindOption | null }): boolean {
  return event.eventKind === "COMPETITION" || event.eventKind === null;
}

/** Display text for an event's type — OTHER falls back to its free-text eventKindOther. Null if the event predates this field. */
export function eventKindLabel(event: { eventKind: EventKindOption | null; eventKindOther: string | null }): string | null {
  if (!event.eventKind) return null;
  if (event.eventKind === "OTHER") return event.eventKindOther?.trim() || "Other";
  return EVENT_KIND_LABELS[event.eventKind];
}

export const TEAMMATE_GENDER_LABELS: Record<TeammateGenderOption, string> = {
  MALE: "Male",
  FEMALE: "Female",
  ANY: "Any gender",
};

export const TEAMMATE_DIVISION_LABELS: Record<TeammateDivisionOption, string> = {
  SCALED: "Scaled",
  INTERMEDIATE: "Intermediate",
  RX: "Rx",
  ANY: "Any division",
};

/** "Looking for 1 x Female Scaled athlete" — omits gender/division when "any". */
export function formatTeammateRequest(
  quantity: number,
  gender: TeammateGenderOption,
  division: TeammateDivisionOption
): string {
  const parts = [gender !== "ANY" && TEAMMATE_GENDER_LABELS[gender], division !== "ANY" && TEAMMATE_DIVISION_LABELS[division]]
    .filter(Boolean)
    .join(" ");
  const athleteWord = quantity === 1 ? "athlete" : "athletes";
  return `Looking for ${quantity} x ${parts ? `${parts} ` : ""}${athleteWord}`;
}

export const PB_LABELS: Record<PbField, string> = {
  backSquatKg: "Back Squat",
  frontSquatKg: "Front Squat",
  ohsKg: "Overhead Squat",
  deadliftKg: "Deadlift",
  sumoDeadliftKg: "Sumo Deadlift",
  deficitDeadliftKg: "Deficit Deadlift",
  cleanPullKg: "Clean Pull",
  snatchPullKg: "Snatch Pull",
  cleanKg: "Clean",
  powerCleanKg: "Power Clean",
  hangCleanKg: "Hang Clean",
  hangPowerCleanKg: "Hang Power Clean",
  cleanAndJerkKg: "Clean and Jerk",
  snatchKg: "Snatch",
  powerSnatchKg: "Power Snatch",
  hangSnatchKg: "Hang Snatch",
  hangPowerSnatchKg: "Hang Power Snatch",
  splitJerkKg: "Split Jerk",
  pushJerkKg: "Push Jerk",
  strictPressKg: "Strict Press",
  shoulderPressKg: "Shoulder Press",
  pushPressKg: "Push Press",
  benchPressKg: "Bench Press",
};

// Before a user customizes their selection (displayedPbs is null), these are
// shown on their profile — the original fixed 8 PBs the app launched with.
export const DEFAULT_DISPLAYED_PBS: PbField[] = [
  "deadliftKg",
  "cleanKg",
  "frontSquatKg",
  "backSquatKg",
  "ohsKg",
  "snatchKg",
  "benchPressKg",
  "splitJerkKg",
];

export function parseDisplayedPbs(value: string | null): PbField[] {
  if (value == null) return DEFAULT_DISPLAYED_PBS;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((v): v is PbField => PB_FIELDS.includes(v)) : [];
  } catch {
    return [];
  }
}

export const WORKOUT_UNIT_LABELS: Record<WorkoutUnitOption, string> = {
  TIME: "Time",
  REPS: "Reps",
  WEIGHT: "Weight",
  ROUNDS_REPS: "Rounds + Reps",
};

// Same gold-bordered-pill treatment as LEVEL_BADGE_CLASSES's RX, reused for
// a logged workout's own Rx/Scaled call (see WorkoutIntensity).
export const WORKOUT_INTENSITY_BADGE_CLASSES: Record<WorkoutIntensityOption, string> = {
  RX: "bg-b2b-pink/10 text-b2b-pink border border-b2b-pink/30",
  SCALED: NEUTRAL_BADGE_CLASSES,
};

export const WORKOUT_INTENSITY_LABELS: Record<WorkoutIntensityOption, string> = {
  RX: "Rx",
  SCALED: "Scaled",
};

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The green-heart badge only ever shows when isSingle is true and the user opted into it. */
export function showsSingleBadge(user: { isSingle: boolean | null; showSingleBadge: boolean }): boolean {
  return user.isSingle === true && user.showSingleBadge;
}

export function parseLookingFor(value: string | null): LookingForOption[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** User.levels is JSON-encoded (see prisma/schema.prisma) — up to MAX_LEVELS values, same parsing as parseLookingFor. */
export function parseLevels(value: string | null): LevelOption[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Parses any JSON-encoded-array string column (Event.division/teamFormat/genderCategory, etc). */
export function parseJsonArray<T extends string>(value: string | null): T[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Parses EventNotice.teammateRequests — one or more athlete asks posted together for the same event. */
export function parseTeammateRequests(value: string | null): TeammateRequest[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
