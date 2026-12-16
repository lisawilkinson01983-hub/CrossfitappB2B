"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { AvatarCropper } from "@/components/AvatarCropper";
import { SendIcon } from "@/components/SendIcon";
import { StoryEditor, type StoryBase, type StoryEditorHandle, type TextBox } from "@/components/StoryEditor";
import { CARD_WIDTH, CARD_HEIGHT, SQUARE_CARD_HEIGHT, PHOTO_OVERLAY_GRADIENTS } from "@/lib/shareCards/templates";
import { MAX_STORY_MENTIONS } from "@/lib/stories";
import { useVisualViewportBox } from "@/lib/useVisualViewportBox";
import type { PbField } from "@/lib/validation";

export type ShareTarget =
  | {
      kind: "post";
      postId: string;
      onShareToFeed: () => void;
      isResult?: boolean;
      // Set when the post being shared is a video — there's no rendered
      // share-card template to offer for footage (loadFeedStoryData has
      // nothing to draw from), so the sheet shares the real file instead,
      // skipping the format-card step entirely.
      video?: { url: string; thumbnail: string | null } | null;
    }
  | { kind: "pb"; field: PbField; value: number; previous: number | null }
  | { kind: "workout"; workoutId: string; wodName: string; sharedToFeed: boolean; onSharedToFeed: () => void }
  | { kind: "result"; resultId: string };

type Format = "A" | "B" | "C";
type Step = "destination" | "format" | "photo" | "recipient" | "preview" | "posted";
// "share" covers Story and/or Instagram — which of those two is decided by
// the toStory/toInstagram checkboxes below, not by this. "dm" is its own
// separate, single-recipient flow (not combinable with the other two).
type Destination = "share" | "dm";
type RecipientOption = { id: string; name: string; photo: string | null };

const FORMAT_LABELS: Record<Format, string> = {
  A: "Photo highlight",
  B: "Quote card",
  C: "Stat card",
};
const PB_FORMAT_LABELS: Record<Format, string> = {
  A: "Trophy",
  B: "Stat + delta",
  C: "Photo overlay",
};
// A competition result has no quote/caption of its own, so format B means
// something different here than for a plain post — see ResultCardB.
const RESULT_FORMAT_LABELS: Record<Format, string> = {
  A: "Photo hero",
  B: "Stat card",
  C: "Certificate",
};
// Same swatches as the Stories text-colour picker (see StoryEditor) — kept
// separate since that one's about story text, this is the result card's
// accent (badge, divider, name) for ResultCardB specifically.
const ACCENT_SWATCHES = ["#b8842a", "#b23a3a", "#2f5fa8", "#3a7a4f", "#9a9a9a"];
const DEFAULT_ACCENT = ACCENT_SWATCHES[0];

function imagePath(target: ShareTarget): string {
  if (target.kind === "post") return `/api/share/post/${target.postId}/image`;
  if (target.kind === "workout") return "/api/share/workout/image";
  if (target.kind === "result") return "/api/share/result/image";
  return "/api/share/pb/image";
}

function imageUrl(
  target: ShareTarget,
  format: Format,
  photo: string | null,
  size: "thumb" | "full",
  accent?: string,
  pattern?: "stripes" | "solid",
  // Only meaningful for a workout, and only for format A/C (see
  // FeedPostA/FeedPostC) — every other target kind ignores this param.
  layout: "story" | "feed" = "story"
): string {
  const params = new URLSearchParams({ format });
  if (size === "thumb") params.set("size", "thumb");
  if (photo) params.set("photo", photo);
  if (layout === "feed") params.set("layout", "feed");
  if (target.kind === "pb") {
    params.set("field", target.field);
    params.set("value", String(target.value));
    if (target.previous != null) params.set("previous", String(target.previous));
  }
  if (target.kind === "workout") {
    params.set("workoutId", target.workoutId);
  }
  if (target.kind === "result") {
    params.set("resultId", target.resultId);
  }
  if ((target.kind === "post" && target.isResult) || target.kind === "result") {
    params.set("accent", accent ?? DEFAULT_ACCENT);
    params.set("pattern", pattern ?? "stripes");
  }
  return `${imagePath(target)}?${params.toString()}`;
}

/**
 * The full share flow — destination (Feed / Story / Instagram) → format (3
 * card styles, live thumbnails from the real image-generation routes) →
 * optional photo swap → a full-size preview of exactly what will be posted
 * → the actual share: Story posts the rendered PNG into the app's own
 * Stories feature (POST /api/stories), Instagram hands it to the device's
 * native share sheet (falling back to a plain download where Web Share
 * isn't available, e.g. desktop). "Share to Feed" for a post reuses the
 * caller's own existing in-app share flow; for a PB it posts a small
 * text-only PR post through /api/profile/pbs/share.
 */
export function ShareSheet({ target, onClose }: { target: ShareTarget; onClose: () => void }) {
  const viewport = useVisualViewportBox(true);
  const [step, setStep] = useState<Step>("destination");
  const [destination, setDestination] = useState<Destination>("share");
  // Only meaningful for a workout — every other target kind keeps its own
  // separate, instant "Share to Feed" button below (see canShareToFeed),
  // never touching this.
  const [toFeed, setToFeed] = useState(target.kind === "workout" && !target.sharedToFeed);
  const [toStory, setToStory] = useState(true);
  const [toInstagram, setToInstagram] = useState(false);
  const [format, setFormat] = useState<Format | "TEXT">("A");
  const [photo, setPhoto] = useState<string | null>(null);
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  // A newly-picked replacement photo's object URL, awaiting the crop/zoom
  // step below — the server always renders the template's photo area with
  // a fixed object-fit/position (see PhotoLayer in shareCards/templates),
  // so reframing a photo that doesn't already match that area's aspect
  // (full-bleed 9:16 for format A, a small square for format C) has to
  // happen client-side before it's uploaded, same as every other
  // photo-into-a-fixed-frame spot in the app (see AvatarCropper).
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  // Which shape the preview step is actually showing — only meaningful (and
  // only ever shown as a switcher) when Feed and Story/Instagram are BOTH
  // checked, since those are two genuinely different renders now (see
  // previewLayout/getFeedSquareFile) and reviewing only one before posting
  // both isn't really reviewing both. Reset to previewLayout's own pick
  // every time the preview step is (re-)entered — see goToPreview.
  const [previewTab, setPreviewTab] = useState<"story" | "feed">("feed");
  const [feedBusy, setFeedBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once a brand-new workout share creates its own feed Post (see
  // doShare's share-to-feed call below) — a "post"/"result" target already
  // has an id to link to from the moment the sheet opens (see
  // linkablePostId/linkableResultId), but a workout doesn't have one until
  // that happens, so the off-platform share row for it only appears on the
  // "posted" step rather than the "destination" step.
  const [sharedPostId, setSharedPostId] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [pattern, setPattern] = useState<"stripes" | "solid">("stripes");
  const [recipientQuery, setRecipientQuery] = useState("");
  const [recipientResults, setRecipientResults] = useState<RecipientOption[]>([]);
  const [recipient, setRecipient] = useState<RecipientOption | null>(null);
  const recipientRequestId = useRef(0);
  // Who to tag on the Story itself (only meaningful for toStory — Instagram
  // is just a hand-off to the OS share sheet, with no mention data to carry
  // along) — same search endpoint and MAX as StoriesBar's own tagging.
  const [tagging, setTagging] = useState(false);
  const tagResultsRef = useRef<HTMLDivElement>(null);
  const [tagQuery, setTagQuery] = useState("");
  const [tagResults, setTagResults] = useState<RecipientOption[]>([]);
  const [taggedUsers, setTaggedUsers] = useState<RecipientOption[]>([]);
  const tagRequestId = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // The flattened result of the text-overlay editor below, once the person
  // has added anything — takes over from the plain rendered template as
  // "the thing that actually gets posted" everywhere a blob is needed.
  // Cleared whenever the underlying template changes (format/photo/accent/
  // pattern) since an edit made on one no longer lines up with another.
  const [editedBlob, setEditedBlob] = useState<Blob | null>(null);
  const [editedPreviewUrl, setEditedPreviewUrl] = useState<string | null>(null);
  // The video equivalent of editedBlob/editedPreviewUrl above — set once the
  // text-overlay editor has exported a with-text version of the real video
  // (see StoryEditor's "video" base kind), taking over as the thing that
  // actually gets posted/sent for a video target.
  const [editedVideo, setEditedVideo] = useState<{ file: File; thumbnail: Blob | null } | null>(null);
  const [editedVideoPreviewUrl, setEditedVideoPreviewUrl] = useState<string | null>(null);
  const [editorBase, setEditorBase] = useState<StoryBase | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  const templateEditorRef = useRef<StoryEditorHandle>(null);
  // The plain, never-text-edited template render/video — cached the first
  // time the editor opens (see getRawPhotoFile/getRawVideoFile) and reused
  // as its `base` on every later open, so "Edit text" a second time edits
  // from the clean original instead of re-exporting an already-flattened
  // export (which would bake text on top of text, and for video, re-encode
  // a re-encode).
  const [rawPhotoFile, setRawPhotoFile] = useState<File | null>(null);
  const [rawVideoFile, setRawVideoFile] = useState<File | null>(null);
  // The live text boxes from the editor's last export (see
  // StoryEditorOutput) — fed back in as the editor's initialBoxes on the
  // next open so the same text is still there, in place and still
  // editable, rather than gone the moment "Done" flattened it once.
  const [textBoxes, setTextBoxes] = useState<TextBox[]>([]);
  // Feed's own square render (see getFeedSquareFile) — kept separate from
  // rawPhotoFile above, which is always the tall Story/Instagram card, since
  // the two can both be in play at once for the same workout (Feed+Story
  // checked together) and need their own independent renders.
  const [feedSquareFile, setFeedSquareFile] = useState<File | null>(null);

  useEffect(() => {
    setEditedBlob(null);
    setRawPhotoFile(null);
    setFeedSquareFile(null);
    setTextBoxes([]);
  }, [format, photo, accent, pattern]);

  useEffect(() => {
    if (!editedBlob) {
      setEditedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(editedBlob);
    setEditedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [editedBlob]);

  useEffect(() => {
    if (!editedVideo) {
      setEditedVideoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(editedVideo.file);
    setEditedVideoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [editedVideo]);

  // The results dropdown renders below the tag-search input, which on a
  // small phone screen can already sit low enough that the on-screen
  // keyboard covers where it appears — scrolling it into view (within the
  // now-scrollable modal panel, see its className) makes the names
  // reachable without the person having to realize they can scroll there
  // themselves.
  useEffect(() => {
    if (tagResults.length > 0) tagResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [tagResults]);

  const isResult = (target.kind === "post" && !!target.isResult) || target.kind === "result";
  const isWorkout = target.kind === "workout";
  // A video post skips the format-card step entirely and shares the real
  // video file for every destination (Story, Instagram, DM) instead of a
  // rendered template — see the `video` field on ShareTarget.
  const video = target.kind === "post" ? (target.video ?? null) : null;
  const isVideo = video !== null;
  // A leaderboard row has no "your feed" of its own to post to here — that
  // flow already exists right after logging a result (see ResultsPrompt);
  // this entry point is Story/Instagram/DM only.
  const canShareToFeed = target.kind !== "result";
  const labels = target.kind === "pb" ? PB_FORMAT_LABELS : isResult ? RESULT_FORMAT_LABELS : FORMAT_LABELS;
  // The feed-post quote card (format B) is dropped — its free-form caption
  // text didn't wrap reliably at render time. PBs keep all three formats;
  // B there is the unrelated "Stat + delta" card, not a quote. A result has
  // its own B (a colour-themeable stat card, no caption involved), so it
  // keeps all three too.
  const formats: Format[] = target.kind === "pb" || isResult ? ["A", "B", "C"] : ["A", "C"];
  const usesPhoto = format === "A" || format === "C";
  // "Text" (today's plain notes+photo feed post, no rendered card) is only
  // offered when Feed is the only thing checked — Story and Instagram both
  // need an actual image to post/hand off, so once either is also checked
  // the format step only offers the two template cards, same as before
  // Feed could be combined with them at all.
  const textFormatAvailable = isWorkout && toFeed && !toStory && !toInstagram;
  // The format thumbnails/preview show whichever shape is actually new here
  // — the Feed's own square card — whenever Feed is checked at all; Story
  // and Instagram's tall card is the long-familiar one and doesn't need a
  // live preview of its own on top. Feed still gets its own square render
  // at share time (see getFeedSquareFile) even when combined with Story/
  // Instagram, which keep using the tall render regardless (see doShare).
  const previewLayout: "story" | "feed" = isWorkout && toFeed ? "feed" : "story";
  // Feed and Story/Instagram are two different renders once both are
  // checked (see previewLayout's own comment) — the preview step shows
  // either one, switched via previewTab, instead of forcing a choice
  // between reviewing one or the other before posting both.
  const bothPreviewsAvailable = isWorkout && toFeed && (toStory || toInstagram);
  const activePreviewLayout: "story" | "feed" = bothPreviewsAvailable ? previewTab : previewLayout;

  // The public, no-login link (see src/app/s/post|result) behind the
  // "share off Box 2 Box" row below — only ever a Post or an EventResult,
  // since those are the only kinds with a real public page to point to. A
  // "post"/"result" target already has an id the moment this sheet opens;
  // a brand-new "workout" target doesn't until doShare() actually creates
  // the Post (see sharedPostId). "pb" has no persisted row at all, so it
  // never gets one.
  const linkablePostId = target.kind === "post" ? target.postId : sharedPostId;
  const linkableResultId = target.kind === "result" ? target.resultId : null;
  const publicShareUrl =
    typeof window === "undefined"
      ? null
      : linkablePostId
        ? `${window.location.origin}/s/post/${linkablePostId}`
        : linkableResultId
          ? `${window.location.origin}/s/result/${linkableResultId}`
          : null;

  function offPlatformShareText(): string {
    if (target.kind === "result") return "Check out this result on Box 2 Box!";
    if (isWorkout) return "Check out my workout on Box 2 Box!";
    return "Check this out on Box 2 Box!";
  }

  async function copyShareLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Clipboard access can be denied — the WhatsApp/X/Facebook buttons
      // alongside this one still work regardless, so this is a quiet no-op
      // rather than an error state.
    }
  }

  useEffect(() => {
    if (!textFormatAvailable && format === "TEXT") setFormat("A");
  }, [textFormatAvailable, format]);

  /** "Copy link"/WhatsApp/X/Facebook — a plain link + prefilled text to
   * whichever app the person picks, rather than another in-app destination.
   * Only rendered where publicShareUrl is set (see its own comment). A
   * plain function returning JSX, not a capitalized component — this is
   * defined inside ShareSheet's own render and closes over its state
   * (linkCopied etc.), so making it a nested component would give React a
   * new component type (and a full remount of this block) on every render. */
  function offPlatformShareRow(url: string) {
    const text = offPlatformShareText();
    return (
      <div className="flex flex-col gap-1.5 rounded-xl bg-b2b-bg p-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-b2b-ink/40">Share off Box 2 Box</span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => copyShareLink(url)}
            className="rounded-full border border-b2b-purple/20 bg-b2b-card px-3 py-1.5 text-xs font-semibold text-b2b-ink hover:border-b2b-pink hover:text-b2b-pink"
          >
            {linkCopied ? "Copied!" : "Copy link"}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-b2b-purple/20 bg-b2b-card px-3 py-1.5 text-xs font-semibold text-b2b-ink hover:border-b2b-pink hover:text-b2b-pink"
          >
            WhatsApp
          </a>
          <a
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-b2b-purple/20 bg-b2b-card px-3 py-1.5 text-xs font-semibold text-b2b-ink hover:border-b2b-pink hover:text-b2b-pink"
          >
            X
          </a>
          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-b2b-purple/20 bg-b2b-card px-3 py-1.5 text-xs font-semibold text-b2b-ink hover:border-b2b-pink hover:text-b2b-pink"
          >
            Facebook
          </a>
        </div>
      </div>
    );
  }

  function destinationLabels(): string[] {
    const labels: string[] = [];
    if (toFeed) labels.push("Feed");
    if (toStory) labels.push("Story");
    if (toInstagram) labels.push("Instagram");
    return labels;
  }
  function joinLabels(labels: string[]): string {
    if (labels.length <= 1) return labels[0] ?? "";
    if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
    return `${labels[0]}, ${labels[1]} & ${labels[2]}`;
  }
  // "Post" for an in-app-only destination (Feed and/or Story) vs "Share"
  // once Instagram (a hand-off to the OS share sheet) or more than one
  // destination is involved — kept as the original wording for Story alone
  // or Instagram alone, generalized to however many of the three are checked.
  function destinationHeading(): string {
    if (destination === "dm") return "Send to someone";
    return `Share to ${joinLabels(destinationLabels())}`;
  }
  function previewHeading(): string {
    const labels = destinationLabels();
    const verb = labels.length > 1 || toInstagram ? "Share" : "Post";
    return `${verb} to ${joinLabels(labels)}`;
  }
  function postedHeading(): string {
    if (destination === "dm") return `Sent to ${recipient?.name ?? "them"}`;
    const labels = destinationLabels();
    const verb = labels.length > 1 || toInstagram ? "Shared" : "Posted";
    return `${verb} to ${joinLabels(labels)}`;
  }

  function openDestination(dest: Destination) {
    setDestination(dest);
    // A video has no format-card to choose — skip straight to recipient
    // picking (dm) or the preview (share), same as goToPreview below.
    if (isVideo) {
      if (dest === "dm") {
        setStep("recipient");
        return;
      }
      setPreviewLoaded(false);
      setStep("preview");
      return;
    }
    setStep("format");
  }

  function goToPreview() {
    if (destination === "dm") {
      setStep("recipient");
      return;
    }
    setPreviewLoaded(false);
    setPreviewTab(previewLayout);
    setStep("preview");
  }

  // "Text" posts immediately from here, the same plain share-to-feed call
  // this used to be before Feed had a format step at all — there's no
  // template render to preview, and (by textFormatAvailable) Story and
  // Instagram are guaranteed off, so there's nothing else left to do.
  function handleFormatContinue() {
    if (format === "TEXT") {
      shareToFeed();
      return;
    }
    goToPreview();
  }

  /** The plain template render, fetched once and cached — see rawPhotoFile. */
  async function getRawPhotoFile(): Promise<File> {
    if (rawPhotoFile) return rawPhotoFile;
    // Only ever called once a template format is actually in play — "Text"
    // never reaches the preview step this feeds (see handleFormatContinue),
    // so `format` is always a real template here despite its wider type.
    const res = await fetch(imageUrl(target, format as Format, photo, "full", accent, pattern));
    if (!res.ok) throw new Error("render failed");
    const blob = await res.blob();
    const file = new File([blob], "template.png", { type: "image/png" });
    setRawPhotoFile(file);
    return file;
  }

  /**
   * Feed's own square render — fetched and cached separately from
   * getRawPhotoFile's tall one (see feedSquareFile), since Feed and Story/
   * Instagram can be checked together and each needs its own shape. Never
   * reached for the "Text" format (see handleFormatContinue), so `format`
   * is a real template here despite its wider type.
   */
  async function getFeedSquareFile(): Promise<File> {
    if (feedSquareFile) return feedSquareFile;
    const res = await fetch(imageUrl(target, format as Format, photo, "full", accent, pattern, "feed"));
    if (!res.ok) throw new Error("render failed");
    const blob = await res.blob();
    const file = new File([blob], "feed-card.png", { type: "image/png" });
    setFeedSquareFile(file);
    return file;
  }

  /** Same idea as getRawPhotoFile, for a video target's own original file. */
  async function getRawVideoFile(): Promise<File> {
    if (rawVideoFile) return rawVideoFile;
    if (!video) throw new Error("no video on this target");
    const res = await fetch(video.url);
    if (!res.ok) throw new Error("video fetch failed");
    const blob = await res.blob();
    const file = new File([blob], "box2box-share.mp4", { type: blob.type || "video/mp4" });
    setRawVideoFile(file);
    return file;
  }

  /** Whatever should actually be posted/sent right now — the text-edited version if there is one, otherwise the plain rendered template. */
  async function resolveFinalBlob(): Promise<Blob> {
    return editedBlob ?? getRawPhotoFile();
  }

  /** Same idea as resolveFinalBlob, for a video target — the text-edited video if there is one, otherwise the original post's own video file (plus its poster frame, if any). */
  async function resolveFinalVideo(): Promise<{ file: File; thumbnail: Blob | null }> {
    if (editedVideo) return editedVideo;
    const file = await getRawVideoFile();
    let thumbnail: Blob | null = null;
    if (video?.thumbnail) {
      const thumbRes = await fetch(video.thumbnail);
      if (thumbRes.ok) thumbnail = await thumbRes.blob();
    }
    return { file, thumbnail };
  }

  async function openTextEditor() {
    setError(null);
    setEditorBusy(true);
    try {
      if (isVideo) {
        const file = await getRawVideoFile();
        setEditorBase({ kind: "video", file });
      } else {
        const file = await getRawPhotoFile();
        setEditorBase({ kind: "photo", file });
      }
    } catch {
      setError("Couldn't open the editor. Please try again.");
    } finally {
      setEditorBusy(false);
    }
  }

  async function confirmTextEdit() {
    if (!templateEditorRef.current) return;
    setEditorBusy(true);
    try {
      const output = await templateEditorRef.current.export();
      setTextBoxes(output.boxes);
      if (output.kind === "photo") setEditedBlob(output.blob);
      else setEditedVideo({ file: output.file, thumbnail: output.thumbnail });
    } catch {
      setError("Couldn't save that text. Please try again.");
    } finally {
      setEditorBusy(false);
      setEditorBase(null);
    }
  }

  async function shareToFeed() {
    if (target.kind === "result") return;
    if (target.kind === "post") {
      target.onShareToFeed();
      onClose();
      return;
    }
    if (target.kind === "workout") {
      if (target.sharedToFeed) return;
      setFeedBusy(true);
      setError(null);
      const res = await fetch(`/api/workouts/${target.workoutId}/share-to-feed`, { method: "POST" });
      setFeedBusy(false);
      if (!res.ok) {
        setError("Couldn't post that. Please try again.");
        return;
      }
      target.onSharedToFeed();
      onClose();
      return;
    }
    setFeedBusy(true);
    setError(null);
    const res = await fetch("/api/profile/pbs/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ field: target.field, value: target.value, previous: target.previous }),
    });
    setFeedBusy(false);
    if (!res.ok) {
      setError("Couldn't post that. Please try again.");
      return;
    }
    onClose();
  }

  async function handleRecipientQueryChange(value: string) {
    setRecipientQuery(value);
    if (!value.trim()) {
      setRecipientResults([]);
      return;
    }
    const thisRequest = ++recipientRequestId.current;
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(value.trim())}`);
    if (thisRequest !== recipientRequestId.current) return;
    if (res.ok) {
      const body = await res.json();
      setRecipientResults(body.users ?? []);
    }
  }

  async function handleTagQueryChange(value: string) {
    setTagQuery(value);
    if (!value.trim()) {
      setTagResults([]);
      return;
    }
    const thisRequest = ++tagRequestId.current;
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(value.trim())}`);
    if (thisRequest !== tagRequestId.current) return;
    if (res.ok) {
      const body = await res.json();
      setTagResults((body.users ?? []).filter((u: RecipientOption) => !taggedUsers.some((t) => t.id === u.id)));
    }
  }

  function addTag(user: RecipientOption) {
    setTaggedUsers((prev) => (prev.length >= MAX_STORY_MENTIONS || prev.some((u) => u.id === user.id) ? prev : [...prev, user]));
    setTagQuery("");
    setTagResults([]);
  }

  function removeTag(userId: string) {
    setTaggedUsers((prev) => prev.filter((u) => u.id !== userId));
  }

  async function sendDm() {
    if (!recipient || sharing) return;
    setSharing(true);
    setError(null);
    try {
      const convRes = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: recipient.id }),
      });
      if (!convRes.ok) throw new Error("conversation failed");
      const { id: conversationId } = await convRes.json();

      const formData = new FormData();
      formData.set("text", target.kind === "workout" ? `Check out my workout — ${target.wodName}` : "Check this out");
      if (isVideo) {
        const { file, thumbnail } = await resolveFinalVideo();
        formData.set("video", file);
        if (thumbnail) formData.set("thumbnail", new File([thumbnail], "thumb.jpg", { type: thumbnail.type || "image/jpeg" }));
      } else {
        const blob = await resolveFinalBlob();
        formData.set("photo", new File([blob], "box2box-share.png", { type: "image/png" }));
      }
      const msgRes = await fetch(`/api/messages/${conversationId}`, { method: "POST", body: formData });
      if (!msgRes.ok) throw new Error("message failed");

      setStep("posted");
      setTimeout(onClose, 1400);
    } catch {
      setError("Couldn't send that. Please try again.");
    } finally {
      setSharing(false);
    }
  }

  function handlePhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;
    setShowPhotoPicker(false);
    setCropSource(URL.createObjectURL(file));
  }

  function handleCropCancel() {
    if (cropSource) URL.revokeObjectURL(cropSource);
    setCropSource(null);
  }

  async function handleCropped(blob: Blob) {
    if (cropSource) URL.revokeObjectURL(cropSource);
    setCropSource(null);
    setUploading(true);
    setError(null);
    const formData = new FormData();
    formData.set("photo", new File([blob], "share-photo.jpg", { type: "image/jpeg" }));
    const res = await fetch("/api/share/upload-photo", { method: "POST", body: formData });
    setUploading(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Couldn't use that photo. Please try again.");
      return;
    }
    const body = await res.json();
    setPhoto(body.url);
  }

  async function doShare() {
    setSharing(true);
    setError(null);
    try {
      // Feed gets its own square render (see getFeedSquareFile) regardless
      // of what Story/Instagram are doing with the tall one below — the
      // "Text" format never reaches doShare at all (see
      // handleFormatContinue), so by the time we're here a template was
      // actually chosen.
      if (toFeed && target.kind === "workout" && !target.sharedToFeed) {
        const blob = await getFeedSquareFile();
        const formData = new FormData();
        formData.set("photo", new File([blob], "feed-share.png", { type: blob.type || "image/png" }));
        const feedRes = await fetch(`/api/workouts/${target.workoutId}/share-to-feed`, {
          method: "POST",
          body: formData,
        });
        if (!feedRes.ok) throw new Error("feed post failed");
        const feedData = await feedRes.json().catch(() => null);
        if (feedData?.postId) setSharedPostId(feedData.postId);
        target.onSharedToFeed();
      }

      // Posting an unedited video straight to Story: have the server copy
      // the file itself rather than fetching it into a Blob here and
      // re-uploading it — see /api/stories/from-post's own comment for why
      // that client round trip turned out to be where real "shared a video
      // to Story and it never plays" failures were actually coming from
      // (nothing stood between a dropped connection mid-fetch and quietly
      // finishing with a truncated copy). Once on-video text has been
      // added (editedVideo), that file only exists client-side, so it
      // still goes through the regular upload below.
      const usesServerVideoCopy = isVideo && !editedVideo && toStory && target.kind === "post";

      if (usesServerVideoCopy && target.kind === "post") {
        const storyRes = await fetch("/api/stories/from-post", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ postId: target.postId, mentionedUserIds: taggedUsers.map((u) => u.id) }),
        });
        if (!storyRes.ok) throw new Error("story post failed");
        window.dispatchEvent(new Event("b2b:story-posted"));
      }

      // Instagram's hand-off and the client-side Story upload both need an
      // actual file in the browser — the server-copy path above doesn't.
      const needsClientFile = toInstagram || (toStory && !usesServerVideoCopy);
      const videoResult = needsClientFile && isVideo ? await resolveFinalVideo() : null;
      const file = needsClientFile
        ? (videoResult ? videoResult.file : new File([await resolveFinalBlob()], "box2box-share.png", { type: "image/png" }))
        : null;

      if (toStory && !usesServerVideoCopy) {
        // A real in-app Story, same as the existing /api/stories feature —
        // not just a hand-off to the OS share sheet.
        const formData = new FormData();
        formData.set(isVideo ? "video" : "photo", file!);
        if (videoResult?.thumbnail) {
          formData.set("thumbnail", new File([videoResult.thumbnail], "thumb.jpg", { type: videoResult.thumbnail.type || "image/jpeg" }));
        }
        taggedUsers.forEach((u) => formData.append("mentionedUserIds", u.id));
        const storyRes = await fetch("/api/stories", { method: "POST", body: formData });
        if (!storyRes.ok) throw new Error("story post failed");
        // StoriesBar only loads its list once on mount — tell any copy of
        // it on this page to refetch so the new story shows up without a
        // full reload (see StoriesBar's matching listener).
        window.dispatchEvent(new Event("b2b:story-posted"));
      }

      if (toInstagram) {
        // Instagram is a third-party app — there's no way to post into it
        // directly, so this genuinely is just a hand-off to the OS share sheet.
        const nav = navigator as Navigator & {
          canShare?: (data: { files: File[] }) => boolean;
          share?: (data: { files: File[]; title?: string }) => Promise<void>;
        };
        if (nav.canShare?.({ files: [file!] }) && nav.share) {
          await nav.share({ files: [file!], title: "Box 2 Box" });
        } else {
          const url = URL.createObjectURL(file!);
          const a = document.createElement("a");
          a.href = url;
          a.download = isVideo ? "box2box-share.mp4" : "box2box-share.png";
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        }
      }

      if (toStory || toFeed) {
        // Feed and Story are both in-app actions with lasting on-screen
        // state to confirm — Instagram's hand-off already showed its own
        // share sheet, so there's nothing more to show for that half alone.
        setStep("posted");
        // A fresh feed Post means a public link row is about to appear here
        // (see publicShareUrl/sharedPostId) — don't yank the screen away
        // after 1.4s before anyone's had a chance to tap "Copy link" etc.;
        // let them close it themselves instead.
        if (!(toFeed && target.kind === "workout" && !target.sharedToFeed)) {
          setTimeout(onClose, 1400);
        }
      } else {
        onClose();
      }
    } catch {
      setError("Couldn't share that. Please try again.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
      onClick={onClose}
    >
      <div
        // max-h-full + overflow-y-auto (bounded by the viewport-aware style
        // above) so this can actually scroll once the on-screen keyboard
        // shrinks the visible area below the panel's natural height —
        // without it, content past whatever fit in that shrunk area (e.g.
        // the tag-search results below the "Search people to tag..."
        // input) was simply unreachable, hidden under the keyboard with no
        // way to scroll to it.
        className="flex max-h-full w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-2xl bg-b2b-card p-4 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        {step !== "destination" && step !== "posted" && (
          <button
            type="button"
            onClick={() => setStep(!isVideo && (step === "preview" || step === "recipient") ? "format" : "destination")}
            className="self-start text-sm text-b2b-ink/50 hover:text-b2b-ink"
          >
            ← Back
          </button>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        {step === "destination" && (
          <>
            <p className="font-semibold text-b2b-ink">
              {target.kind === "pb"
                ? "Share your PB"
                : isWorkout
                  ? "Share this workout"
                  : target.kind === "result"
                    ? "Share this result"
                    : "Share this post"}
            </p>
            {canShareToFeed && !isWorkout && (
              <button
                type="button"
                onClick={shareToFeed}
                disabled={feedBusy}
                className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-b2b-bg disabled:opacity-50"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-b2b-bg text-base">
                  ↪
                </span>
                <span>
                  <span className="block text-sm font-semibold text-b2b-ink">
                    {feedBusy ? "Posting..." : "Share to Feed"}
                  </span>
                  <span className="block text-xs text-b2b-ink/50">Posts a copy to your own feed</span>
                </span>
              </button>
            )}
            <div className="flex flex-col gap-1 rounded-xl bg-b2b-bg p-1.5">
              {isWorkout && (
                <button
                  type="button"
                  onClick={() => !target.sharedToFeed && setToFeed((v) => !v)}
                  disabled={target.sharedToFeed}
                  className="flex items-center gap-3 rounded-lg px-1.5 py-2 text-left hover:bg-b2b-pink/10 disabled:opacity-60"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-[10px] font-bold ${
                      toFeed || target.sharedToFeed ? "border-b2b-pink bg-b2b-pink text-white" : "border-b2b-ink/25 text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-b2b-purple/15 text-base text-b2b-purple">
                    ↪
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-b2b-ink">
                      {target.sharedToFeed ? "Already on your feed" : "Share to Feed"}
                    </span>
                    <span className="block text-xs text-b2b-ink/50">Posts a copy to your own feed</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setToStory((v) => !v)}
                className="flex items-center gap-3 rounded-lg px-1.5 py-2 text-left hover:bg-b2b-pink/10"
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-[10px] font-bold ${
                    toStory ? "border-b2b-pink bg-b2b-pink text-white" : "border-b2b-ink/25 text-transparent"
                  }`}
                >
                  ✓
                </span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-b2b-pink text-base text-white">
                  ◎
                </span>
                <span>
                  <span className="block text-sm font-semibold text-b2b-pink">Share to Story</span>
                  <span className="block text-xs text-b2b-ink/50">Posts to your Box 2 Box story</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setToInstagram((v) => !v)}
                className="flex items-center gap-3 rounded-lg px-1.5 py-2 text-left hover:bg-b2b-pink/10"
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-[10px] font-bold ${
                    toInstagram ? "border-b2b-pink bg-b2b-pink text-white" : "border-b2b-ink/25 text-transparent"
                  }`}
                >
                  ✓
                </span>
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base text-white"
                  style={{ background: "linear-gradient(135deg, #f09433, #e6683c, #dc2743, #cc2366, #bc1888)" }}
                >
                  ◇
                </span>
                <span>
                  <span className="block text-sm font-semibold text-b2b-ink">Share to Instagram</span>
                  <span className="block text-xs text-b2b-ink/50">Also opens your device's share sheet</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => openDestination("share")}
                disabled={!toFeed && !toStory && !toInstagram}
                className="mx-1.5 mt-1 rounded-full bg-b2b-ink px-4 py-2.5 text-center text-sm font-semibold text-b2b-bg disabled:opacity-40"
              >
                Continue
              </button>
            </div>
            {publicShareUrl && offPlatformShareRow(publicShareUrl)}
            {isWorkout && (
              <button
                type="button"
                onClick={() => openDestination("dm")}
                className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-b2b-bg"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-b2b-purple/15 text-b2b-purple">
                  <SendIcon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-b2b-ink">Send to someone</span>
                  <span className="block text-xs text-b2b-ink/50">Sends it straight to their inbox</span>
                </span>
              </button>
            )}
            <button type="button" onClick={onClose} className="mt-1 text-center text-sm text-b2b-ink/50 hover:underline">
              Cancel
            </button>
          </>
        )}

        {step === "format" && (
          <>
            <p className="font-semibold text-b2b-ink">{destinationHeading()}
            </p>
            <div className="flex justify-center gap-3">
              {textFormatAvailable && (
                <button type="button" onClick={() => setFormat("TEXT")} className="flex flex-col items-center gap-1.5">
                  <span
                    className={`flex items-center justify-center overflow-hidden rounded-lg border-2 bg-b2b-bg font-display text-2xl text-b2b-ink/50 ${
                      format === "TEXT" ? "border-b2b-pink" : "border-transparent"
                    }`}
                    // Only ever shown when Feed is the sole destination
                    // (see textFormatAvailable), where previewLayout is
                    // always "feed" — square, matching the other swatches.
                    style={{ width: 72, height: 72 }}
                  >
                    Aa
                  </span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                      format === "TEXT" ? "bg-b2b-pink text-white" : "border border-b2b-ink/25"
                    }`}
                  >
                    {format === "TEXT" && "✓"}
                  </span>
                </button>
              )}
              {formats.map((f) => (
                <button key={f} type="button" onClick={() => setFormat(f)} className="flex flex-col items-center gap-1.5">
                  <span
                    className={`block overflow-hidden rounded-lg border-2 ${
                      format === f ? "border-b2b-pink" : "border-transparent"
                    }`}
                    style={previewLayout === "feed" ? { width: 72, height: 72 } : { width: 72, height: 128 }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl(target, f, photo, "thumb", accent, pattern, previewLayout)}
                      alt={labels[f]}
                      width={72}
                      height={previewLayout === "feed" ? 72 : 128}
                      className="h-full w-full object-cover"
                    />
                  </span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                      format === f ? "bg-b2b-pink text-white" : "border border-b2b-ink/25"
                    }`}
                  >
                    {format === f && "✓"}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-center text-xs text-b2b-ink/50">{format === "TEXT" ? "Text" : labels[format]} selected</p>

            {isResult && format === "B" && (
              <div className="flex flex-col items-center gap-2 rounded-lg bg-b2b-bg p-3">
                <div className="flex items-center gap-2">
                  {ACCENT_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Use colour ${c}`}
                      onClick={() => setAccent(c)}
                      className={`h-7 w-7 rounded-full border-2 ${accent === c ? "border-b2b-ink" : "border-transparent"}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <label className="relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-b2b-ink/20 text-xs text-b2b-ink/60">
                    +
                    <input
                      type="color"
                      value={accent}
                      onChange={(e) => setAccent(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
                <div className="flex rounded-full bg-b2b-purple/10 p-1">
                  <button
                    type="button"
                    onClick={() => setPattern("stripes")}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      pattern === "stripes" ? "bg-b2b-pink text-white" : "text-b2b-ink/55"
                    }`}
                  >
                    Stripes
                  </button>
                  <button
                    type="button"
                    onClick={() => setPattern("solid")}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      pattern === "solid" ? "bg-b2b-pink text-white" : "text-b2b-ink/55"
                    }`}
                  >
                    Solid
                  </button>
                </div>
              </div>
            )}

            {usesPhoto && (
              <button
                type="button"
                onClick={() => setShowPhotoPicker(true)}
                className="text-center text-sm font-medium text-b2b-pink hover:underline"
              >
                Change photo
              </button>
            )}

            <button
              type="button"
              onClick={handleFormatContinue}
              disabled={feedBusy}
              className="mt-1 rounded-full bg-b2b-ink px-4 py-3 text-center text-sm font-semibold text-b2b-bg disabled:opacity-50"
            >
              {feedBusy ? "Posting..." : "Continue"}
            </button>
          </>
        )}

        {step === "recipient" && (
          <>
            <p className="font-semibold text-b2b-ink">Send to someone</p>
            {recipient ? (
              <div className="flex items-center gap-2 rounded-xl bg-b2b-bg px-2 py-2">
                <Avatar photo={recipient.photo} name={recipient.name} size={28} />
                <span className="flex-1 text-sm font-medium text-b2b-ink">{recipient.name}</span>
                <button
                  type="button"
                  onClick={() => setRecipient(null)}
                  aria-label={`Remove ${recipient.name}`}
                  className="text-b2b-ink/40 hover:text-b2b-ink"
                >
                  ×
                </button>
              </div>
            ) : (
              <div className="relative">
                <input
                  type="text"
                  value={recipientQuery}
                  onChange={(e) => handleRecipientQueryChange(e.target.value)}
                  placeholder="Search people by name..."
                  className="w-full rounded border border-gray-300 px-3 py-2 text-base focus:border-b2b-pink focus:outline-none"
                />
                {recipientResults.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full overflow-hidden rounded border border-gray-200 bg-b2b-card shadow-lg">
                    {recipientResults.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => {
                          setRecipient(user);
                          setRecipientQuery("");
                          setRecipientResults([]);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-b2b-bg"
                      >
                        <Avatar photo={user.photo} name={user.name} size={28} />
                        {user.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={sendDm}
              disabled={!recipient || sharing}
              className="mt-1 rounded-full bg-b2b-ink px-4 py-3 text-center text-sm font-semibold text-b2b-bg disabled:opacity-50"
            >
              {sharing ? "Sending..." : "Send"}
            </button>
          </>
        )}

        {step === "preview" && (
          <>
            <p className="font-semibold text-b2b-ink">{previewHeading()}</p>
            {bothPreviewsAvailable && (
              <div className="mx-auto flex gap-2 rounded-full bg-b2b-bg p-1">
                {(["feed", "story"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setPreviewTab(tab);
                      setPreviewLoaded(false);
                    }}
                    className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                      activePreviewLayout === tab
                        ? "bg-b2b-ink text-b2b-bg"
                        : "text-b2b-ink/60 hover:text-b2b-ink"
                    }`}
                  >
                    {tab === "feed" ? "Feed" : toInstagram ? "Story & Instagram" : "Story"}
                  </button>
                ))}
              </div>
            )}
            <div
              className={`relative mx-auto overflow-hidden rounded-xl ${isVideo ? "bg-black" : "bg-b2b-bg"}`}
              style={activePreviewLayout === "feed" ? { width: 220, aspectRatio: "1 / 1" } : { width: 220, aspectRatio: "9 / 16" }}
            >
              {isVideo ? (
                // key forces a fresh <video> element when the source URL
                // changes (e.g. text added) — reusing one across sources
                // can leave it stuck showing the previous poster frame.
                <video
                  key={editedVideoPreviewUrl ?? video!.url}
                  src={editedVideoPreviewUrl ?? video!.url}
                  poster={editedVideoPreviewUrl ? undefined : video!.thumbnail ?? undefined}
                  controls
                  playsInline
                  muted
                  loop
                  className="h-full w-full object-contain"
                />
              ) : (
                <>
                  {!previewLoaded && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-xs text-b2b-ink/40">Loading preview...</span>
                    </div>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      // editedPreviewUrl (the text-edited version) only ever
                      // comes from the tall Story/Instagram render — see
                      // resolveFinalBlob — so it must not leak into the Feed tab.
                      (activePreviewLayout === "story" ? editedPreviewUrl : null) ??
                      imageUrl(target, format as Format, photo, "full", accent, pattern, activePreviewLayout)
                    }
                    alt="Preview of what will be posted"
                    onLoad={() => setPreviewLoaded(true)}
                    className={`h-full w-full object-cover transition-opacity ${
                      previewLoaded || (activePreviewLayout === "story" && editedPreviewUrl) ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </>
              )}
            </div>
            <p className="text-center text-xs text-b2b-ink/50">This is exactly what will be posted</p>

            {activePreviewLayout === "story" && (
              <div className="flex justify-center gap-4">
                <button
                  type="button"
                  onClick={openTextEditor}
                  disabled={editorBusy}
                  className="text-sm font-medium text-b2b-pink hover:underline disabled:opacity-50"
                >
                  {editorBusy ? "Loading..." : editedBlob || editedVideo ? "Edit text" : "Add text"}
                </button>
                {(editedBlob || editedVideo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditedBlob(null);
                      setEditedVideo(null);
                      setTextBoxes([]);
                    }}
                    className="text-sm font-medium text-b2b-ink/50 hover:text-b2b-ink hover:underline"
                  >
                    Remove text
                  </button>
                )}
              </div>
            )}

            {toStory && (
              <div className="flex flex-col gap-2">
                {taggedUsers.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {taggedUsers.map((u) => (
                      <span
                        key={u.id}
                        className="flex items-center gap-1.5 rounded-full bg-b2b-bg py-1 pl-1.5 pr-2 text-sm text-b2b-ink"
                      >
                        <Avatar photo={u.photo} name={u.name} size={20} />
                        {u.name}
                        <button
                          type="button"
                          onClick={() => removeTag(u.id)}
                          aria-label={`Remove ${u.name} from tags`}
                          className="text-b2b-ink/40 hover:text-b2b-ink"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {tagging ? (
                  <div className="relative">
                    <input
                      type="text"
                      autoFocus
                      value={tagQuery}
                      onChange={(e) => handleTagQueryChange(e.target.value)}
                      placeholder="Search people to tag..."
                      className="w-full rounded-full border border-gray-300 px-4 py-2 text-base focus:border-b2b-pink focus:outline-none"
                    />
                    {tagResults.length > 0 && (
                      <div
                        ref={tagResultsRef}
                        className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-b2b-card shadow-lg"
                      >
                        {tagResults.map((user) => (
                          <button
                            key={user.id}
                            type="button"
                            onClick={() => addTag(user)}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-b2b-bg"
                          >
                            <Avatar photo={user.photo} name={user.name} size={28} />
                            {user.name}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTagging(false);
                        setTagQuery("");
                        setTagResults([]);
                      }}
                      className="mt-1 block text-center text-xs text-b2b-ink/50 hover:underline"
                    >
                      Done tagging
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTagging(true)}
                    className="text-center text-sm font-medium text-b2b-pink hover:underline"
                  >
                    {taggedUsers.length > 0 ? "Tag someone else" : "Tag people"}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={doShare}
              disabled={sharing}
              className="mt-1 rounded-full bg-b2b-ink px-4 py-3 text-center text-sm font-semibold text-b2b-bg disabled:opacity-50"
            >
              {sharing ? "Posting..." : previewHeading()}
            </button>
          </>
        )}

        {step === "posted" && (
          <div className="flex w-full flex-col items-center gap-2 py-6">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-b2b-pink text-2xl text-white">
              ✓
            </span>
            <p className="font-semibold text-b2b-ink">{postedHeading()}</p>
            {/* Only ever new here for a workout — post/result already showed
                this on the destination step the moment the sheet opened.
                Its presence is also why this screen doesn't auto-close
                itself (see doShare) — someone reading this far deserves a
                clear way out again. */}
            {publicShareUrl && (
              <>
                <div className="mt-2 w-full">{offPlatformShareRow(publicShareUrl)}</div>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-1 rounded-full bg-b2b-ink px-4 py-2 text-sm font-semibold text-b2b-bg"
                >
                  Done
                </button>
              </>
            )}
          </div>
        )}

        {step === "format" && showPhotoPicker && (
          <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setShowPhotoPicker(false)}>
            <div
              className="flex w-full max-w-sm flex-col gap-1 rounded-t-2xl bg-b2b-card p-4 sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="mb-1 font-semibold text-b2b-ink">Choose a photo</p>
              <button
                type="button"
                onClick={() => {
                  setPhoto(null);
                  setShowPhotoPicker(false);
                }}
                className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-b2b-bg"
              >
                <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${!photo ? "bg-b2b-pink text-white" : "border border-b2b-ink/25"}`}>
                  {!photo && "✓"}
                </span>
                {isResult ? "Use event photo" : isWorkout ? "Use workout photo" : "Use profile picture"}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-b2b-bg disabled:opacity-50"
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-b2b-ink/25 text-[10px]" />
                {uploading ? "Uploading..." : "Choose from library"}
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-b2b-bg disabled:opacity-50"
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-b2b-ink/25 text-[10px]" />
                Take a photo
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoFile} className="hidden" />
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handlePhotoFile} className="hidden" />
              <button
                type="button"
                onClick={() => setShowPhotoPicker(false)}
                className="mt-2 rounded-full bg-b2b-ink px-4 py-2.5 text-center text-sm font-semibold text-b2b-bg"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>

      {editorBase && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-black" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setEditorBase(null)}
            aria-label="Cancel"
            className="absolute right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20"
            style={{ top: "max(1rem, env(safe-area-inset-top))" }}
          >
            ×
          </button>
          <div className="flex flex-1 flex-col overflow-hidden">
            <StoryEditor ref={templateEditorRef} base={editorBase} initialBoxes={textBoxes} />
          </div>
          <div className="p-4">
            <button
              type="button"
              onClick={confirmTextEdit}
              disabled={editorBusy}
              className="w-full rounded-full bg-white py-3 text-center text-sm font-semibold text-gray-900 disabled:opacity-50"
            >
              {editorBusy ? "Saving..." : "Done"}
            </button>
          </div>
        </div>
      )}

      {cropSource && (
        // AvatarCropper's own root has no click handler of its own (its
        // other call sites never sit inside another backdrop's onClick) —
        // without stopping propagation here, tapping any of its buttons
        // (including "Use photo") bubbled up to this sheet's own outer
        // backdrop div and closed the entire sheet instead of just the
        // cropper.
        <div onClick={(e) => e.stopPropagation()}>
          <AvatarCropper
            imageSrc={cropSource}
            onCancel={handleCropCancel}
            onCropped={handleCropped}
            // Format C's photo is a small square badge/medallion (see
            // ResultCardC/FeedStoryC); format A is the full-bleed card
            // itself, rendered server-side at FULL_SCALE (see
            // shareCards/render.ts — a server-only module, not importable
            // here) — 4x CARD_WIDTH, and 4x CARD_HEIGHT (1920, tall) for
            // Story/Instagram or 4x CARD_WIDTH again (1080, square) when
            // Feed's own square card (see previewLayout) is what's actually
            // getting this photo.
            aspect={format === "C" || previewLayout === "feed" ? 1 : CARD_WIDTH / CARD_HEIGHT}
            cropShape={format === "C" ? "round" : "rect"}
            outputWidth={format === "C" ? 720 : CARD_WIDTH * 4}
            outputHeight={format === "C" ? 720 : (previewLayout === "feed" ? CARD_WIDTH : CARD_HEIGHT) * 4}
            enableFilters
            // Format C's photo is a small badge with no text over it — only
            // format A's full-bleed card actually bakes text onto the photo
            // itself (see FeedStoryA/FeedPostA), so only it needs a guide.
            // The 48/14 design-unit offsets are those templates' own fixed
            // overlay position, turned into percentages of whichever card
            // height this crop is actually headed for.
            textGuide={
              format === "A"
                ? {
                    gradient: previewLayout === "feed" ? PHOTO_OVERLAY_GRADIENTS.feed : PHOTO_OVERLAY_GRADIENTS.story,
                    bottomPercent: (48 / (previewLayout === "feed" ? SQUARE_CARD_HEIGHT : CARD_HEIGHT)) * 100,
                    sidePercent: (14 / CARD_WIDTH) * 100,
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
