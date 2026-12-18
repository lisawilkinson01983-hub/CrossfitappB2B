import { z } from "zod";
import { OTHER_GYM, UNAFFILIATED } from "./gyms";
import { COUNTRIES } from "./countries";
import { isValidDateOfBirth } from "./age";

export const LEVELS = ["SCALED", "INTERMEDIATE", "RX"] as const;
export type LevelOption = (typeof LEVELS)[number];
// An athlete competing across two abilities (e.g. Scaled and Intermediate)
// can pick both, so teammate searches/matching find them under either.
export const MAX_LEVELS = 2;

export const ACCOUNT_TYPES = ["ATHLETE", "AFFILIATE"] as const;
export type AccountTypeOption = (typeof ACCOUNT_TYPES)[number];

export const GENDERS = ["MALE", "FEMALE", "PREFER_NOT_TO_DISCLOSE"] as const;
export type GenderOption = (typeof GENDERS)[number];

export const LOOKING_FOR_OPTIONS = ["TEAM_MATES", "FRIENDS", "DEEPER_CONNECTION"] as const;
export type LookingForOption = (typeof LOOKING_FOR_OPTIONS)[number];

export const USER_STATUSES = ["FIGHTING_FIT", "ADAPTING", "INJURED"] as const;
export type UserStatusOption = (typeof USER_STATUSES)[number];

export const statusSchema = z.object({
  status: z.enum(USER_STATUSES).nullable(),
});

export const WORKOUT_UNITS = ["TIME", "REPS", "WEIGHT", "ROUNDS_REPS"] as const;
export type WorkoutUnitOption = (typeof WORKOUT_UNITS)[number];

export const WORKOUT_INTENSITIES = ["RX", "SCALED"] as const;
export type WorkoutIntensityOption = (typeof WORKOUT_INTENSITIES)[number];

// "NA" opts out of the field entirely (e.g. a social event with no ability
// requirement) — see the `toggle` helper in EventSubmitForm, which treats it
// as mutually exclusive with the real values.
export const EVENT_DIVISIONS = ["SCALED", "RX", "INTERMEDIATE", "NA"] as const;
export type EventDivisionOption = (typeof EVENT_DIVISIONS)[number];

export const EVENT_TEAM_FORMATS = ["SINGLES", "PAIRS", "TEAMS", "NA"] as const;
export type EventTeamFormatOption = (typeof EVENT_TEAM_FORMATS)[number];

export const EVENT_GENDER_CATEGORIES = ["MALE", "FEMALE", "MIXED", "NA"] as const;
export type EventGenderCategoryOption = (typeof EVENT_GENDER_CATEGORIES)[number];

export const EVENT_KINDS = ["COMPETITION", "SOCIAL", "OTHER"] as const;
export type EventKindOption = (typeof EVENT_KINDS)[number];

export const REPORT_TARGET_TYPES = [
  "USER",
  "POST",
  "COMMENT",
  "MESSAGE",
  "EVENT_NOTICE",
  "EVENT_NOTICE_COMMENT",
  "WORKOUT_COMMENT",
  "PB_COMMENT",
  "WALL_POST",
  "WALL_POST_COMMENT",
  "CLIP",
  "CLIP_COMMENT",
] as const;
export type ReportTargetTypeOption = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  "SPAM",
  "HARASSMENT",
  "HATE",
  "NUDITY",
  "VIOLENCE",
  "SELF_HARM",
  "IMPERSONATION",
  "OTHER",
] as const;
export type ReportReasonOption = (typeof REPORT_REASONS)[number];

// For a "looking for teammates" notice request — distinct from the event's
// own EventGenderCategory/EventDivision since a request about one person
// also needs an "any" option.
export const TEAMMATE_GENDERS = ["MALE", "FEMALE", "ANY"] as const;
export type TeammateGenderOption = (typeof TEAMMATE_GENDERS)[number];

export const TEAMMATE_DIVISIONS = ["SCALED", "INTERMEDIATE", "RX", "ANY"] as const;
export type TeammateDivisionOption = (typeof TEAMMATE_DIVISIONS)[number];

// The full benchmark-movement catalog.
export const PB_FIELDS = [
  "backSquatKg",
  "frontSquatKg",
  "ohsKg",
  "deadliftKg",
  "sumoDeadliftKg",
  "deficitDeadliftKg",
  "cleanPullKg",
  "snatchPullKg",
  "cleanKg",
  "powerCleanKg",
  "hangCleanKg",
  "hangPowerCleanKg",
  "cleanAndJerkKg",
  "snatchKg",
  "powerSnatchKg",
  "hangSnatchKg",
  "hangPowerSnatchKg",
  "splitJerkKg",
  "pushJerkKg",
  "strictPressKg",
  "shoulderPressKg",
  "pushPressKg",
  "benchPressKg",
] as const;
export type PbField = (typeof PB_FIELDS)[number];

// Grouped the way they're presented in the "Add more" picker on the
// edit-profile form.
export const PB_CATEGORIES: { label: string; fields: PbField[] }[] = [
  { label: "Squats", fields: ["backSquatKg", "frontSquatKg", "ohsKg"] },
  {
    label: "Deadlift family",
    fields: ["deadliftKg", "sumoDeadliftKg", "deficitDeadliftKg", "cleanPullKg", "snatchPullKg"],
  },
  {
    label: "Clean variations",
    fields: ["cleanKg", "powerCleanKg", "hangCleanKg", "hangPowerCleanKg", "cleanAndJerkKg"],
  },
  {
    label: "Snatch variations",
    fields: ["snatchKg", "powerSnatchKg", "hangSnatchKg", "hangPowerSnatchKg"],
  },
  { label: "Jerk variations", fields: ["splitJerkKg", "pushJerkKg"] },
  { label: "Presses", fields: ["strictPressKg", "shoulderPressKg", "pushPressKg", "benchPressKg"] },
];

// A user can record any number of PBs, but only this many show on their
// profile at once. Before a user has customized their selection, these
// original 8 fields are used as the default (see DEFAULT_DISPLAYED_PBS in
// src/lib/labels.ts).
export const MAX_DISPLAYED_PBS = 8;

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  agreedToTerms: z.literal(true, {
    errorMap: () => ({ message: "You must agree to the Terms of Service and Privacy Policy" }),
  }),
  confirmedAge: z.literal(true, {
    errorMap: () => ({ message: "You must confirm you're at least 18 years old" }),
  }),
  inviteCode: z.string().trim().optional(),
  // A TeamInviteLink token from a freeform teammate's WhatsApp invite link
  // (see TeamRosterTrigger) — an invalid/stale one is ignored at signup
  // time, same as a bad inviteCode, so it's unvalidated here beyond shape.
  teamInviteToken: z.string().trim().optional(),
});

/** Treat empty-string form fields as "not provided" instead of failing validation. */
const emptyToUndefined = (value: unknown) =>
  value === "" || value === null || value === undefined ? undefined : value;

export const addProfileSchema = z
  .object({
    // Required for an ATHLETE profile; an AFFILIATE profile's name is
    // derived later from whichever gym it picks (see /api/profile), so this
    // flow doesn't ask for one.
    name: z.preprocess(emptyToUndefined, z.string().trim().min(1, "Name is required").optional()),
    accountType: z.enum(["ATHLETE", "AFFILIATE"]),
  })
  .superRefine((data, ctx) => {
    if (data.accountType === "ATHLETE" && !data.name) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Name is required", path: ["name"] });
    }
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Missing reset token"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

/** Form checkboxes send "on" when checked and nothing at all when unchecked. */
export const checkboxToBoolean = z.preprocess((v) => v === "on" || v === true, z.boolean());

/** A three-way Yes/No/unanswered select, sent as "true" | "false" | "". */
export const optionalYesNo = z.preprocess(
  emptyToUndefined,
  z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true"))
);

const optionalPositiveKg = z.preprocess(emptyToUndefined, z.coerce.number().positive().optional());

export const profileSchema = z
  .object({
    // Required for an ATHLETE (see the superRefine below) — an AFFILIATE
    // profile's name is instead derived server-side from affiliateGym (see
    // /api/profile), so EditProfileForm doesn't even ask for one.
    name: z.preprocess(emptyToUndefined, z.string().trim().min(1, "Name is required").optional()),
    // AFFILIATE accounts (a gym, not an athlete) skip level/PBs/relationship/
    // looking-for entirely — see the superRefine below and EditProfileForm.
    accountType: z.enum(ACCOUNT_TYPES).default("ATHLETE"),
    bio: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
    dateOfBirth: z.preprocess(
      emptyToUndefined,
      z.coerce
        .date({ errorMap: () => ({ message: "Enter a valid date of birth" }) })
        .refine(isValidDateOfBirth, { message: "You must be between 13 and 120 years old" })
        .optional()
    ),
    gender: z.preprocess(emptyToUndefined, z.enum(GENDERS).optional()),
    area: z.string().trim().min(1, "Area is required"),
    country: z.preprocess(emptyToUndefined, z.enum(COUNTRIES).optional()),
    // Not a fixed enum: any approved Gym name is selectable (see the dropdown
    // in EditProfileForm), not just the curated few in AFFILIATE_GYMS — the
    // route validates the submitted value against the actual Gym table.
    affiliateGym: z.string().trim().min(1, "Select a gym"),
    affiliateGymOther: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
    // Only meaningful for an AFFILIATE account — shown as a button on their
    // profile page (see ProfileDetails).
    website: z.preprocess(emptyToUndefined, z.string().trim().url("Enter a valid website URL").optional()),
    levels: z.array(z.enum(LEVELS)).max(MAX_LEVELS, `Select up to ${MAX_LEVELS} levels`).default([]),
    // Optional — not every athlete competes in the Open. Self-reported, 1
    // through 10, re-entered each year once that year's results are out
    // (see User.openLevel).
    openLevel: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10).optional()),
    crossfitSinceYear: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1970).max(new Date().getFullYear()).optional()
    ),
    crossfitSinceMonth: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(12).optional()),
    lookingFor: z.array(z.enum(LOOKING_FOR_OPTIONS)).default([]),
    showLookingFor: checkboxToBoolean,
    isSingle: optionalYesNo,
    showRelationshipStatus: checkboxToBoolean,
    showSingleBadge: checkboxToBoolean,
    showAge: checkboxToBoolean,
    isPrivate: checkboxToBoolean,
    // Only meaningful for an AFFILIATE account — asks to be confirmed as the
    // legitimate owner/manager of the gym named in affiliateGym.
    verificationRequested: checkboxToBoolean,
    ...(Object.fromEntries(PB_FIELDS.map((field) => [field, optionalPositiveKg])) as Record<
      PbField,
      typeof optionalPositiveKg
    >),
    displayedPbs: z
      .array(z.enum(PB_FIELDS))
      .max(MAX_DISPLAYED_PBS, `You can display up to ${MAX_DISPLAYED_PBS} PBs`)
      .default([]),
  })
  .superRefine((data, ctx) => {
    if (data.affiliateGym === OTHER_GYM && !data.affiliateGymOther) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter your gym name", path: ["affiliateGymOther"] });
    }
    if (data.accountType === "ATHLETE" && !data.name) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Name is required", path: ["name"] });
    }
    if (data.accountType === "AFFILIATE" && data.affiliateGym === UNAFFILIATED) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select which gym you run", path: ["affiliateGym"] });
    }
    if (data.accountType === "ATHLETE" && data.levels.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select a level", path: ["levels"] });
    }
    // lookingFor is no longer asked at signup (see ProfileSetupWizard) —
    // only required, if at all, by interestedInEditSchema below, for
    // someone who opts into Settings → Edit profile → Interested in.
  });

// Used by the quick PB editor on the profile page's "Key PBs" card — only
// the PB fields themselves, not the rest of profileSchema's required fields.
export const pbEditSchema = z.object({
  ...(Object.fromEntries(PB_FIELDS.map((field) => [field, optionalPositiveKg])) as Record<
    PbField,
    typeof optionalPositiveKg
  >),
  displayedPbs: z
    .array(z.enum(PB_FIELDS))
    .max(MAX_DISPLAYED_PBS, `You can display up to ${MAX_DISPLAYED_PBS} PBs`)
    .default([]),
});

// Used by the "Ability" edit-profile page (level, Open badge, CrossFitting
// since) — split out of profileSchema the same way pbEditSchema already is,
// so this section can save on its own without the rest of the profile form.
export const abilityEditSchema = z
  .object({
    levels: z.array(z.enum(LEVELS)).max(MAX_LEVELS, `Select up to ${MAX_LEVELS} levels`).default([]),
    openLevel: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10).optional()),
    crossfitSinceYear: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1970).max(new Date().getFullYear()).optional()
    ),
    crossfitSinceMonth: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(12).optional()),
  })
  .superRefine((data, ctx) => {
    if (data.levels.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select a level", path: ["levels"] });
    }
  });

// Used by the "Interested in" edit-profile page (search tags + relationship
// status) — same split-out-of-profileSchema pattern as abilityEditSchema.
export const interestedInEditSchema = z
  .object({
    lookingFor: z.array(z.enum(LOOKING_FOR_OPTIONS)).default([]),
    isSingle: optionalYesNo,
    showRelationshipStatus: checkboxToBoolean,
    showSingleBadge: checkboxToBoolean,
  })
  .superRefine((data, ctx) => {
    if (data.lookingFor.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Choose at least one", path: ["lookingFor"] });
    }
  });

// A generous ceiling rather than a real limit — CrossFit's Open dates back
// to 2011, and this just needs to reject obvious garbage, not police which
// years actually had an Open.
const competitionYear = z.coerce.number().int().min(2000).max(2100);
const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());
// Free text, not an enum — the Open's own gender/age divisions (and the
// Community Cup's) don't map onto this app's Gender/Level fields and change
// year to year, so it's entered and displayed exactly as typed.
const competitionDivision = z.string().trim().min(1, "Division is required").max(60);
const optionalCompetitionText = z.preprocess(emptyToUndefined, z.string().trim().max(60).optional());

// Used by the signup wizard's optional "Competition stats" step and its
// Settings → Edit profile twin (see CompetitionStatsEditor) — one PATCH
// wholesale-replaces a user's rows for both tables at once, same pattern as
// pbEditSchema's displayedPbs above.
export const competitionStatsSchema = z.object({
  openResults: z
    .array(
      z.object({
        year: competitionYear,
        division: competitionDivision,
        overallRank: optionalPositiveInt,
        countryRank: optionalPositiveInt,
      })
    )
    .max(30),
  communityCupResults: z
    .array(
      z.object({
        year: competitionYear,
        division: competitionDivision,
        rank: optionalPositiveInt,
        competition: optionalCompetitionText,
      })
    )
    .max(30),
});
export type CompetitionStatsInput = z.infer<typeof competitionStatsSchema>;

// Rounds/reps are their own fields (not packed into `score`) only for the
// ROUNDS_REPS unit; every other unit keeps using the free-text `score`.
export const workoutSchema = z
  .object({
    wodName: z.string().trim().min(1, "WOD name is required"),
    score: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    rounds: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).optional()),
    reps: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).optional()),
    unit: z.enum(WORKOUT_UNITS, { errorMap: () => ({ message: "Select a unit" }) }),
    intensity: z.enum(WORKOUT_INTENSITIES, { errorMap: () => ({ message: "Select Rx or Scaled" }) }),
    description: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
    notes: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
    isPb: checkboxToBoolean,
    sharedToFeed: checkboxToBoolean,
  })
  .refine(
    (data) => (data.unit === "ROUNDS_REPS" ? data.rounds !== undefined && data.reps !== undefined : !!data.score),
    { message: "Score is required", path: ["score"] }
  );

// contentText alone doesn't say whether a photo came along too, so "must have
// text or a photo" is checked in the route handler, not here.
export const postSchema = z.object({
  contentText: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  // Sent as an explicit "true"/"false" string (not a bare checkbox) so
  // "not sent at all" — the ordinary feed composer, which always shares to
  // the feed — can default to true, distinct from "sent as false" — media
  // added straight to the gallery with the "post to feed" option off.
  sharedToFeed: z
    .preprocess(emptyToUndefined, z.enum(["true", "false"]).optional())
    .transform((v) => v === undefined || v === "true"),
  // The GIF's own direct media URL from the search picker (see
  // src/lib/tenor.ts) — not re-uploaded, just linked.
  gifUrl: z.preprocess(emptyToUndefined, z.string().trim().url().max(500).optional()),
  // Tags this post to an event — its photos/videos then also show up in
  // that event's own Gallery (see getEventGalleryItems), same as the
  // profile Gallery pulling from a user's posts. Existence/visibility is
  // checked server-side (see /api/posts), not here.
  eventId: z.preprocess(emptyToUndefined, z.string().optional()),
});

export const commentSchema = z
  .object({
    text: z.string().trim().max(1000).optional().default(""),
    // The GIF's own direct media URL from the search picker (see
    // src/lib/tenor.ts) — not re-uploaded, just linked.
    gifUrl: z.preprocess(emptyToUndefined, z.string().trim().url().max(500).optional()),
  })
  .refine((data) => data.text.length > 0 || data.gifUrl, {
    message: "Comment can't be empty",
    path: ["text"],
  });

// Any single emoji (including multi-codepoint ZWJ/skin-tone sequences) from
// the full EmojiPicker, not just the fixed REACTION_EMOJIS shortlist — bounded
// in length rather than restricted to an enum, since the picker now offers
// hundreds of options (see src/lib/emoji.ts).
export const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(8),
});

// One of an event's numbered workouts (see EventWorkout) — standards/workflow
// are optional since a title-only placeholder ("workout not released yet")
// is a reasonable thing to post ahead of the competition. `number` is picked
// by whoever's adding it (not auto-assigned) since the first one entered
// isn't necessarily "Workout 1" — e.g. only workout 3's details might be
// out yet. Uniqueness per event is enforced at the DB level (see
// EventWorkout's @@unique) and surfaced as a friendly error by the route.
export const eventWorkoutSchema = z.object({
  title: z.string().trim().min(1, "Give this workout a title").max(100),
  number: z.coerce.number().int().min(1, "Enter a workout number").max(99),
  workout: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  standards: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  workflow: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  scaledWorkout: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  scaledStandards: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  scaledWorkflow: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

export const teammateRequestSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(20),
  gender: z.enum(TEAMMATE_GENDERS),
  division: z.enum(TEAMMATE_DIVISIONS),
});
export type TeammateRequest = z.infer<typeof teammateRequestSchema>;

// Two modes, one endpoint: a plain free-text notice (text required), or one
// or more structured "looking for teammates" requests for the same event —
// posted together as a single notice so they share one feed card. Never
// both empty.
// "At least one of text/teammateRequests/a photo" is checked in the route
// instead of a .refine here, since a photo arrives as a FormData File
// alongside this schema's fields rather than through it.
export const eventNoticeSchema = z.object({
  text: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
  teammateRequests: z.array(teammateRequestSchema).max(20).optional(),
  // Also cross-post this search to the main feed (see linkedEventId on Post).
  postToFeed: z.boolean().optional(),
  // The GIF's own direct media URL from the search picker (see
  // src/lib/tenor.ts) — not re-uploaded, just linked. Mutually exclusive
  // with a photo/video attachment, same as Comment/Message.
  gifUrl: z.preprocess(emptyToUndefined, z.string().trim().url().max(500).optional()),
});

// Editing an existing notice only ever changes its text — a free-text
// notice's message, or a teammate request's optional extra detail. The
// teammateRequests themselves aren't editable, same as a Post's linked
// workout/event isn't editable via postSchema.
export const eventNoticeEditSchema = z.object({
  text: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
});

// A saved "find a team" search (see EventTeammateAlert) — same
// gender/division shape as one line of a teammateRequestSchema, minus quantity.
export const teammateAlertSchema = z.object({
  gender: z.enum(TEAMMATE_GENDERS),
  division: z.enum(TEAMMATE_DIVISIONS),
});

// The image is a required upload, handled outside this schema (see
// /api/events/submit) the same way post/workout photos are.
export const eventSubmissionSchema = z
  .object({
    name: z.string().trim().min(1, "Event name is required"),
    date: z.coerce.date({ errorMap: () => ({ message: "Enter a valid start date" }) }),
    endDate: z.preprocess(emptyToUndefined, z.coerce.date({ errorMap: () => ({ message: "Enter a valid end date" }) }).optional()),
    isOnline: checkboxToBoolean,
    location: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    // Required unless the event is private or social (see the superRefine
    // below) — a private meetup or a social often has no website of its own
    // to link to.
    websiteUrl: z.preprocess(emptyToUndefined, z.string().trim().url("Enter a valid website URL").optional()),
    description: z.string().trim().min(1, "Event information is required").max(2000),
    // Required unless the event is social (see the superRefine below) — a
    // social has no ability/team/gender structure to speak of.
    division: z.array(z.enum(EVENT_DIVISIONS)).default([]),
    teamFormat: z.array(z.enum(EVENT_TEAM_FORMATS)).default([]),
    genderCategory: z.array(z.enum(EVENT_GENDER_CATEGORIES)).default([]),
    // A private event skips review and is only visible to whoever's invited
    // (see EventInvite) — meant for social meetups and gym-only competitions
    // rather than public listings.
    isPrivate: checkboxToBoolean,
    eventKind: z.enum(EVENT_KINDS, { errorMap: () => ({ message: "Select an event type" }) }),
    // Only required when eventKind is "OTHER" — see the superRefine below.
    eventKindOther: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  })
  .superRefine((data, ctx) => {
    if (!data.isOnline && !data.location) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Location is required", path: ["location"] });
    }
    if (data.endDate && data.endDate < data.date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "End date can't be before the start date",
        path: ["endDate"],
      });
    }
    if (data.eventKind === "OTHER" && !data.eventKindOther) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Describe the event type", path: ["eventKindOther"] });
    }
    if (!data.isPrivate && data.eventKind !== "SOCIAL" && !data.websiteUrl) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Event website is required", path: ["websiteUrl"] });
    }
    if (data.eventKind !== "SOCIAL") {
      if (data.division.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select at least one division", path: ["division"] });
      }
      if (data.teamFormat.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select at least one team format", path: ["teamFormat"] });
      }
      if (data.genderCategory.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select at least one gender category",
          path: ["genderCategory"],
        });
      }
    }
  });

// Used only by an admin directly editing an existing event (see
// /api/events/[id]). Deliberately more lenient than eventSubmissionSchema:
// a curated listing (added via Prisma Studio or a backfill script, not
// through the public submission form) may never have had a website,
// division, team format, or gender category set, and an admin editing one
// other field shouldn't be forced to invent values for those just to save.
export const eventEditSchema = z
  .object({
    name: z.string().trim().min(1, "Event name is required"),
    date: z.coerce.date({ errorMap: () => ({ message: "Enter a valid start date" }) }),
    endDate: z.preprocess(emptyToUndefined, z.coerce.date({ errorMap: () => ({ message: "Enter a valid end date" }) }).optional()),
    isOnline: checkboxToBoolean,
    location: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    websiteUrl: z.preprocess(emptyToUndefined, z.string().trim().url("Enter a valid website URL").optional()),
    description: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
    division: z.array(z.enum(EVENT_DIVISIONS)).optional().default([]),
    teamFormat: z.array(z.enum(EVENT_TEAM_FORMATS)).optional().default([]),
    genderCategory: z.array(z.enum(EVENT_GENDER_CATEGORIES)).optional().default([]),
    // Switchable after creation too — see eventSubmissionSchema's isPrivate
    // comment for what private means. Unlike there, going public here never
    // requires a website (this schema stays lenient throughout).
    isPrivate: checkboxToBoolean,
    eventKind: z.preprocess(emptyToUndefined, z.enum(EVENT_KINDS).optional()),
    eventKindOther: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  })
  .superRefine((data, ctx) => {
    if (!data.isOnline && !data.location) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Location is required", path: ["location"] });
    }
    if (data.endDate && data.endDate < data.date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "End date can't be before the start date",
        path: ["endDate"],
      });
    }
    if (data.eventKind === "OTHER" && !data.eventKindOther) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Describe the event type", path: ["eventKindOther"] });
    }
  });

// The logo is a required upload, handled outside this schema (see
// /api/gyms/submit) the same way event/post/workout photos are.
export const gymSubmissionSchema = z.object({
  name: z.string().trim().min(1, "Affiliate name is required"),
  address: z.string().trim().min(1, "Address is required"),
  websiteUrl: z.string().trim().url("Enter a valid website URL"),
  description: z.string().trim().min(1, "Some information about the affiliate is required").max(2000),
});

// Used only by an admin directly editing an existing affiliate (see
// /api/gyms/[id]) — more lenient than gymSubmissionSchema, since a curated
// or manually-added row may never have had a website or description set.
export const gymEditSchema = z.object({
  name: z.string().trim().min(1, "Affiliate name is required"),
  address: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  websiteUrl: z.preprocess(emptyToUndefined, z.string().trim().url("Enter a valid website URL").optional()),
  description: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
});

// Who to invite to a private event — see src/lib/eventInvites.ts for how
// this gets resolved into actual user ids.
export const eventInviteAudienceSchema = z.object({
  userIds: z.array(z.string()).max(200).default([]),
  inviteFollowers: checkboxToBoolean,
  inviteAffiliateGym: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

// Teammates tagged when marking "I'm participating" on a competition — see
// /api/events/[id]/participate. Optional; skipping is always allowed.
export const eventParticipateSchema = z.object({
  teammateIds: z.array(z.string()).max(20).optional().default([]),
  // A teammate who isn't on Box 2 Box yet — tagged by plain name rather than
  // a profile link, alongside teammateIds above.
  teammateNames: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
  // Optional — naming a team (or just tagging teammates without one) both
  // create a Team row; skipping both stays a solo join (see
  // POST /api/events/[id]/participate).
  teamName: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
  // Join an already-named team instead of creating a new one — mutually
  // exclusive with teamName/teammateIds/teammateNames above (see the route).
  teamId: z.preprocess(emptyToUndefined, z.string().optional()),
});

export const messageSchema = z
  .object({
    text: z.string().trim().max(2000).optional().default(""),
    // The GIF's own direct media URL from the search picker (see
    // src/lib/tenor.ts) — not re-uploaded, just linked.
    gifUrl: z.preprocess(emptyToUndefined, z.string().trim().url().max(500).optional()),
  })
  .refine((data) => data.text.length > 0 || data.gifUrl, {
    message: "Message can't be empty",
    path: ["text"],
  });

// Empty string clears bookingEmail back to null (routes bookings to in-app
// messages instead) — see /api/gyms/[id]/book's PATCH.
export const gymBookingEmailSchema = z.object({
  bookingEmail: z.preprocess(emptyToUndefined, z.string().trim().email("Enter a valid email address").optional()),
});

export const changeEmailSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newEmail: z.string().trim().email("Enter a valid email address"),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "New password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });


export const reportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.string().min(1),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).optional(),
});

// Every field here narrows the audience further — all optional, and none
// selected means "everyone". Shared between the live "N people match" count
// (see /api/admin/notices/preview) and actually sending (/api/admin/notices).
export const noticeAudienceSchema = z.object({
  gender: z.preprocess(emptyToUndefined, z.enum(GENDERS).optional()),
  minAge: z.preprocess(emptyToUndefined, z.coerce.number().int().min(13).max(120).optional()),
  maxAge: z.preprocess(emptyToUndefined, z.coerce.number().int().min(13).max(120).optional()),
  level: z.preprocess(emptyToUndefined, z.enum(LEVELS).optional()),
  affiliateGym: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  country: z.preprocess(emptyToUndefined, z.enum(COUNTRIES).optional()),
  areaQuery: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  radiusMiles: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
});

export const noticeSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  body: z.string().trim().min(1, "Message is required").max(2000),
  audience: noticeAudienceSchema,
});
