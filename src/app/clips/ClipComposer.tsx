"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/Avatar";
import { CameraIcon } from "@/components/CameraIcon";
import { StoryEditor, type StoryBase, type StoryEditorHandle, type StoryEditorOutput } from "@/components/StoryEditor";
import { MAX_CLIP_VIDEO_BYTES, MAX_CLIP_VIDEO_MB, MAX_CLIP_VIDEO_SECONDS, MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/media";
import { nativeCameraAvailable, pickPhotoFromNativeLibrary } from "@/lib/nativeCamera";
import { readVideoInfo } from "@/lib/readVideoInfo";
import { MAX_STORY_MENTIONS } from "@/lib/stories";
import { MAX_CLIP_CAPTION_LENGTH, type ClipCardData } from "@/lib/clipShared";

type UserOption = { id: string; name: string; photo: string | null };

/**
 * Making a clip works like making a story — pick a photo or video, add text
 * in the same editor, tag people — with two differences: there's no
 * text-only option (a clip always has something to watch), and it gets a
 * caption, since it sticks around instead of vanishing after 24 hours.
 */
export function ClipComposer({
  onClose,
  onPosted,
  initialFile = null,
  loadingShared = false,
}: {
  onClose: () => void;
  onPosted: (clip: ClipCardData) => void;
  /** A video/photo shared in from another app (see src/lib/nativeSharedMedia.ts). */
  initialFile?: File | null;
  /** Still reading a shared file in — show a loading state instead of the picker. */
  loadingShared?: boolean;
}) {
  const [base, setBase] = useState<Exclude<StoryBase, { kind: "color" }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [posting, setPosting] = useState(false);
  const editorRef = useRef<StoryEditorHandle>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const [tagging, setTagging] = useState(false);
  const [tagQuery, setTagQuery] = useState("");
  const [tagResults, setTagResults] = useState<UserOption[]>([]);
  const [taggedUsers, setTaggedUsers] = useState<UserOption[]>([]);
  const tagRequestId = useRef(0);

  async function handlePickedFile(file: File) {
    setError(null);
    if (file.type.startsWith("video/")) {
      let info;
      try {
        info = await readVideoInfo(file);
      } catch {
        setError("Couldn't read that video — please try a different file");
        return;
      }
      if (info.duration > MAX_CLIP_VIDEO_SECONDS + 0.5) {
        setError(`Clips can be up to ${formatLimit(MAX_CLIP_VIDEO_SECONDS)} (this one is ${formatLimit(Math.round(info.duration))})`);
        return;
      }
      if (file.size > MAX_CLIP_VIDEO_BYTES) {
        setError(`That video is too big to upload (over ${MAX_CLIP_VIDEO_MB}MB) — try exporting it at 1080p`);
        return;
      }
      setBase({ kind: "video", file });
    } else {
      if (file.size > MAX_PHOTO_BYTES) {
        setError(`Photo must be smaller than ${MAX_PHOTO_MB}MB`);
        return;
      }
      setBase({ kind: "photo", file });
    }
  }

  async function handleInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await handlePickedFile(file);
  }

  async function pickPhoto() {
    if (!nativeCameraAvailable()) {
      photoInputRef.current?.click();
      return;
    }
    const result = await pickPhotoFromNativeLibrary();
    if ("cancelled" in result) return;
    if ("error" in result) {
      setError(`Couldn't open your photo library (${result.error})`);
      return;
    }
    await handlePickedFile(result.file);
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
      setTagResults((body.users ?? []).filter((u: UserOption) => !taggedUsers.some((t) => t.id === u.id)));
    }
  }

  function addTag(user: UserOption) {
    setTaggedUsers((prev) =>
      prev.length >= MAX_STORY_MENTIONS || prev.some((u) => u.id === user.id) ? prev : [...prev, user]
    );
    setTagQuery("");
    setTagResults([]);
  }

  async function share() {
    if (!base || posting || !editorRef.current) return;
    setPosting(true);
    setError(null);

    let output: StoryEditorOutput;
    try {
      output = await editorRef.current.export({ videoOverlay: true });
    } catch {
      setPosting(false);
      setError("Couldn't prepare that clip — please try again.");
      return;
    }

    const formData = new FormData();
    if (output.kind === "video") {
      formData.set("video", output.file);
      if (output.thumbnail) formData.set("thumbnail", output.thumbnail, "thumbnail.jpg");
      if (output.overlay) formData.set("overlay", output.overlay, "overlay.png");
    } else {
      formData.set("photo", output.blob, "clip.jpg");
    }
    if (caption.trim()) formData.set("caption", caption.trim());
    taggedUsers.forEach((u) => formData.append("mentionedUserIds", u.id));

    const res = await fetch("/api/clips", { method: "POST", body: formData });
    setPosting(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Couldn't post that. Please try again.");
      return;
    }
    const body: { clip: ClipCardData } = await res.json();
    onPosted(body.clip);
  }

  // Rendered into <body> so it sits above the bottom tab bar — inside the
  // Clips feed it would be trapped under the bar's stacking order.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Opened with a file shared in from another app — go straight to editing.
  useEffect(() => {
    if (initialFile) void handlePickedFile(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new shared file arrives
  }, [initialFile]);
  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleInput} />
      <input ref={videoInputRef} type="file" accept="video/mp4,video/quicktime" className="hidden" onChange={handleInput} />

      <div
        className="flex shrink-0 items-center justify-between px-4 pb-3"
        style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}
      >
        <button
          type="button"
          onClick={base ? () => setBase(null) : onClose}
          aria-label={base ? "Back" : "Close"}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xl hover:bg-white/20"
        >
          {base ? "‹" : "×"}
        </button>
        <p className="text-base font-semibold">New clip</p>
        <div className="h-9 w-9" />
      </div>

      {!base && loadingShared ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          <p className="text-sm text-white/70">Opening your video…</p>
        </div>
      ) : !base ? (
        <div className="flex flex-1 flex-col justify-center gap-6 px-6">
          {error && <p className="text-center text-sm text-red-400">{error}</p>}
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-3 border border-white/15 bg-white/5 hover:bg-white/10"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-8 w-8">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <path d="M10 9v6l5-3z" fill="currentColor" stroke="none" />
              </svg>
              <span className="text-sm font-semibold">Video</span>
            </button>
            <button
              type="button"
              onClick={pickPhoto}
              className="flex aspect-square flex-col items-center justify-center gap-3 border border-white/15 bg-white/5 hover:bg-white/10"
            >
              <CameraIcon className="h-8 w-8" />
              <span className="text-sm font-semibold">Photo</span>
            </button>
          </div>
          <p className="text-center text-xs text-white/50">
            Videos up to {formatLimit(MAX_CLIP_VIDEO_SECONDS)}. Clips are public: anyone on Box 2 Box can see them, even if
            they don&apos;t follow you.
          </p>
        </div>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <StoryEditor ref={editorRef} base={base} />
          </div>

          <div className="shrink-0 p-4" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value.slice(0, MAX_CLIP_CAPTION_LENGTH))}
              rows={2}
              placeholder="Write a caption..."
              style={{ backgroundColor: "rgba(255,255,255,0.1)", color: "#fff" }}
              className="mb-3 w-full resize-none rounded-2xl border border-white/30 bg-white/10 px-4 py-2.5 text-base text-white placeholder:text-white/50 focus:border-white/60 focus:outline-none"
            />

            {taggedUsers.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {taggedUsers.map((u) => (
                  <span key={u.id} className="flex items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1.5 pr-2 text-sm">
                    <Avatar photo={u.photo} name={u.name} size={20} />
                    {u.name}
                    <button
                      type="button"
                      onClick={() => setTaggedUsers((prev) => prev.filter((t) => t.id !== u.id))}
                      aria-label={`Remove ${u.name} from tags`}
                      className="text-white/60 hover:text-white"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {tagging ? (
              <div className="relative mb-3">
                <input
                  type="text"
                  autoFocus
                  value={tagQuery}
                  onChange={(e) => handleTagQueryChange(e.target.value)}
                  placeholder="Search people to tag..."
                  style={{ backgroundColor: "rgba(255,255,255,0.1)", color: "#fff" }}
                  className="w-full rounded-full border border-white/30 bg-white/10 px-4 py-2.5 text-base text-white placeholder:text-white/50 focus:border-white/60 focus:outline-none"
                />
                {tagResults.length > 0 && (
                  <div className="absolute bottom-full z-10 mb-1 w-full overflow-hidden rounded-lg border border-white/10 bg-black shadow-lg">
                    {tagResults.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => addTag(user)}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-white/10"
                      >
                        <Avatar photo={user.photo} name={user.name} size={28} />
                        {user.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setTagging(true)}
                className="mb-3 text-sm font-medium text-white/80 hover:text-white"
              >
                🏷️ Tag people
              </button>
            )}

            {error && <p className="mb-2 text-center text-sm text-red-400">{error}</p>}
            <button
              type="button"
              onClick={share}
              disabled={posting}
              className="w-full rounded-full bg-b2b-pink py-3 text-sm font-semibold text-white hover:bg-b2b-pink-dark disabled:opacity-50"
            >
              {posting ? "Sharing..." : "Share clip"}
            </button>
            <p className="mt-2 text-center text-xs text-white/50">Public: anyone on Box 2 Box can see and follow you from it.</p>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}

function formatLimit(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m} minute${m === 1 ? "" : "s"}`;
}
