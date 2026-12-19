"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CommentIcon } from "@/components/CommentIcon";
import { CommentsPopout } from "@/components/CommentsPopout";
import { Avatar } from "@/components/Avatar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FollowButton } from "@/components/FollowButton";
import { LikeIcon } from "@/components/LikeIcon";
import { MoreIcon } from "@/components/MoreIcon";
import { MuteIcon } from "@/components/MuteIcon";
import { ReportButton } from "@/components/ReportButton";
import { ShareIcon } from "@/components/ShareIcon";
import { useDoubleTap } from "@/lib/useDoubleTap";
import type { ClipCardData } from "@/lib/clipShared";
import { SHARED_MEDIA_EVENT, getPendingSharedMedia, readSharedMedia } from "@/lib/nativeSharedMedia";
import { ClipComposer } from "./ClipComposer";

// Room left at the bottom of each clip for the fixed tab bar (and the
// raised Clips button sitting on top of it), so the author/caption block
// never ends up underneath it.
const TAB_BAR_CLEARANCE = "calc(5.5rem + env(safe-area-inset-bottom))";

export function ClipsFeed({
  initialClips,
  initialCursor,
  currentUser,
  commentsClipId = null,
  author = null,
  openShared = false,
}: {
  initialClips: ClipCardData[];
  initialCursor: string | null;
  currentUser: { id: string; name: string; photo: string | null };
  /** Open this clip's comments on arrival (from a comment notification). */
  commentsClipId?: string | null;
  /** Set when showing one athlete's clips, opened from their profile grid. */
  author?: { id: string; name: string } | null;
  /** Arrived from a share in the store app — open the composer with it. */
  openShared?: boolean;
}) {
  const router = useRouter();
  const [sharedFile, setSharedFile] = useState<File | null>(null);
  const [loadingShared, setLoadingShared] = useState(false);
  const [clips, setClips] = useState(initialClips);
  const [cursor, setCursor] = useState(initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(initialClips[0]?.id ?? null);
  // One sound setting for the whole feed, like Reels: unmute once and every
  // clip after that plays with sound until you mute again.
  const [muted, setMuted] = useState(true);
  const [composing, setComposing] = useState(false);

  // A video/photo shared in from CapCut, Edits, the gallery… (store app only).
  useEffect(() => {
    let cancelled = false;
    async function takeShared() {
      const info = await getPendingSharedMedia();
      if (!info || cancelled) return;
      setComposing(true);
      setLoadingShared(true);
      try {
        const file = await readSharedMedia(info);
        if (!cancelled && file) setSharedFile(file);
      } catch (err) {
        console.error("Couldn't open shared media", err);
      } finally {
        if (!cancelled) setLoadingShared(false);
      }
    }
    if (openShared) void takeShared();
    const onEvent = () => void takeShared();
    window.addEventListener(SHARED_MEDIA_EVENT, onEvent);
    return () => {
      cancelled = true;
      window.removeEventListener(SHARED_MEDIA_EVENT, onEvent);
    };
  }, [openShared]);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Whichever clip fills most of the screen is the one that plays.
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            setActiveId((entry.target as HTMLElement).dataset.clipId ?? null);
          }
        }
      },
      { root, threshold: [0.6] }
    );
    root.querySelectorAll("[data-clip-id]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [clips]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const res = await fetch(
      `/api/clips?before=${encodeURIComponent(cursor)}${author ? `&user=${encodeURIComponent(author.id)}` : ""}`
    );
    setLoadingMore(false);
    if (!res.ok) return;
    const body: { clips: ClipCardData[]; nextCursor: string | null } = await res.json();
    setClips((prev) => {
      const seen = new Set(prev.map((c) => c.id));
      return [...prev, ...body.clips.filter((c) => !seen.has(c.id))];
    });
    setCursor(body.nextCursor);
  }, [cursor, loadingMore]);

  // Fetch the next batch a few clips before the end, so swiping never hits a wall.
  useEffect(() => {
    const index = clips.findIndex((c) => c.id === activeId);
    if (index >= 0 && index >= clips.length - 3) loadMore();
  }, [activeId, clips, loadMore]);

  function updateClip(id: string, patch: Partial<ClipCardData>) {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function onPosted(clip: ClipCardData) {
    setComposing(false);
    setClips((prev) => [clip, ...prev]);
    setActiveId(clip.id);
    setJumpToTop(true);
  }

  // After posting, jump to your new clip at the top — once it's actually
  // rendered, not before (scrolling first would land on the old top clip).
  const [jumpToTop, setJumpToTop] = useState(false);
  useEffect(() => {
    if (!jumpToTop) return;
    scrollerRef.current?.scrollTo({ top: 0 });
    setJumpToTop(false);
  }, [jumpToTop, clips]);

  return (
    <div className="fixed inset-0 z-10 bg-black text-white">
      <div
        ref={scrollerRef}
        className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain [overflow-anchor:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {clips.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="font-display text-4xl leading-none">No clips yet</p>
            <p className="max-w-xs text-sm text-white/60">
              Share a PB, a partner WOD or the chaos of competition day. Clips are public, so everyone on Box 2 Box
              can find them.
            </p>
            <button
              type="button"
              onClick={() => setComposing(true)}
              className="rounded-full bg-b2b-pink px-6 py-3 text-sm font-semibold text-white hover:bg-b2b-pink-dark"
            >
              Post the first clip
            </button>
          </div>
        ) : (
          clips.map((clip) => (
            <ClipItem
              key={clip.id}
              clip={clip}
              active={clip.id === activeId}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onChange={(patch) => updateClip(clip.id, patch)}
              onDeleted={() => setClips((prev) => prev.filter((c) => c.id !== clip.id))}
              openCommentsInitially={clip.id === commentsClipId}
            />
          ))
        )}
        {loadingMore && (
          <div className="flex h-24 items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          </div>
        )}
      </div>

      {/* Overlay header — over the clip itself, like Reels, rather than the
          beige NavBar every other page uses. */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/50 to-transparent px-4 pb-6"
        style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}
      >
        {author ? (
          <div className="pointer-events-auto flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => router.back()}
              aria-label="Back"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <h1 className="truncate font-display text-2xl leading-none drop-shadow">
              {author.id === currentUser.id ? "Your clips" : `${author.name}'s clips`}
            </h1>
          </div>
        ) : (
          <h1 className="font-display text-3xl leading-none drop-shadow">Clips</h1>
        )}
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => setComposing(true)}
            aria-label="Create a clip"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
          </button>
          <Link href="/profile" aria-label="Your profile" className="rounded-full bg-b2b-card ring-2 ring-white/70">
            <Avatar photo={currentUser.photo} name={currentUser.name} size={30} />
          </Link>
        </div>
      </div>

      {composing && (
        <ClipComposer
          onClose={() => {
            setComposing(false);
            setSharedFile(null);
          }}
          onPosted={(clip) => {
            setSharedFile(null);
            onPosted(clip);
          }}
          initialFile={sharedFile}
          loadingShared={loadingShared}
        />
      )}
    </div>
  );
}

function ClipItem({
  clip,
  active,
  muted,
  onToggleMute,
  onChange,
  onDeleted,
  openCommentsInitially = false,
}: {
  clip: ClipCardData;
  active: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onChange: (patch: Partial<ClipCardData>) => void;
  onDeleted: () => void;
  openCommentsInitially?: boolean;
}) {
  const [commentsOpen, setCommentsOpen] = useState(openCommentsInitially);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  async function closeComments() {
    setCommentsOpen(false);
    // The popout doesn't report what changed, so re-read the count.
    const res = await fetch(`/api/clips/${clip.id}/comments`).catch(() => null);
    if (!res?.ok) return;
    const body = await res.json().catch(() => null);
    if (Array.isArray(body?.comments)) onChange({ commentCount: body.comments.length });
  }
  const videoRef = useRef<HTMLVideoElement>(null);
  const [heartBurst, setHeartBurst] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [captionOpen, setCaptionOpen] = useState(false);

  // Only the clip on screen plays; the rest stay paused (and rewound, so
  // swiping back to one starts it from the top, as Reels does).
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (active) {
      // Set the property directly before playing: React's `muted` prop
      // doesn't reliably reach the element in time, and browsers only
      // allow autoplay for a video they can see is muted.
      el.muted = muted;
      el.play().catch(() => {});
    } else {
      el.pause();
      el.currentTime = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- muted changes are handled below without restarting playback
  }, [active]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  async function setLiked(liked: boolean) {
    const previous = { likedByMe: clip.likedByMe, likeCount: clip.likeCount };
    onChange({ likedByMe: liked, likeCount: Math.max(0, clip.likeCount + (liked ? 1 : -1)) });
    const res = await fetch(`/api/clips/${clip.id}/like`, { method: liked ? "POST" : "DELETE" });
    if (!res.ok) {
      onChange(previous);
      return;
    }
    const body = await res.json();
    onChange({ likedByMe: body.liked, likeCount: body.likeCount });
  }

  const handleTap = useDoubleTap(
    () => {
      setHeartBurst((n) => n + 1);
      if (!clip.likedByMe) setLiked(true);
    },
    () => {
      if (clip.video) onToggleMute();
    }
  );

  async function share() {
    const url = `${window.location.origin}/clips?clip=${clip.id}`;
    const nav = navigator as Navigator & { share?: (data: { url: string; title?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ url, title: `${clip.author.name} on Box 2 Box` });
        return;
      } catch {
        // Cancelled or unsupported — fall back to copying the link.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setToast("Link copied");
    } catch {
      setToast("Couldn't copy the link");
    }
  }

  async function deleteClip() {
    setDeleting(true);
    const res = await fetch(`/api/clips/${clip.id}`, { method: "DELETE" });
    setDeleting(false);
    setConfirmingDelete(false);
    if (res.ok) onDeleted();
    else setToast("Couldn't delete that clip");
  }

  const showFollow = !clip.isMine && clip.followStatus !== "following";

  return (
    <section data-clip-id={clip.id} data-active={active || undefined} className="relative h-[100dvh] w-full snap-start snap-always overflow-hidden bg-black">
      <div className="absolute inset-0" onClick={handleTap}>
        {clip.video && clip.videoOverlay ? (
          // Same 9:16 cover framing as the editor, so the text layer lines
          // up with the video exactly whatever the screen's shape.
          <div
            className="absolute left-1/2 top-1/2 aspect-[9/16] -translate-x-1/2 -translate-y-1/2"
            style={{ width: "max(100%, calc(100dvh * 9 / 16))" }}
          >
            <video
              ref={videoRef}
              src={clip.video}
              poster={clip.videoThumbnail ?? undefined}
              muted={muted}
              loop
              playsInline
              preload={active ? "auto" : "metadata"}
              className="h-full w-full object-cover"
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- served upload path */}
            <img src={clip.videoOverlay} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
          </div>
        ) : clip.video ? (
          <video
            ref={videoRef}
            src={clip.video}
            poster={clip.videoThumbnail ?? undefined}
            muted={muted}
            loop
            playsInline
            preload={active ? "auto" : "metadata"}
            className="h-full w-full object-cover"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- served upload path, same as stories
          <img src={clip.photo ?? ""} alt="" className="h-full w-full object-cover" />
        )}
      </div>

      {heartBurst > 0 && (
        <div key={heartBurst} className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <LikeIcon filled className="h-28 w-28 animate-[clipHeart_0.8s_ease-out_forwards] text-white drop-shadow-lg" />
        </div>
      )}

      {clip.video && muted && active && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 p-3 opacity-0 animate-[clipHint_2.4s_ease-out]">
          <MuteIcon muted className="h-6 w-6" />
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/75 to-transparent" />

      {/* Right-hand action rail. */}
      <div
        className="absolute right-3 flex flex-col items-center gap-5 text-xs font-medium"
        style={{ bottom: `calc(${TAB_BAR_CLEARANCE} + 4.5rem)` }}
      >
        <button
          type="button"
          onClick={() => setLiked(!clip.likedByMe)}
          aria-label={clip.likedByMe ? "Unlike" : "Like"}
          aria-pressed={clip.likedByMe}
          className="flex flex-col items-center gap-1"
        >
          <LikeIcon filled={clip.likedByMe} className={`h-8 w-8 drop-shadow ${clip.likedByMe ? "text-b2b-pink" : ""}`} />
          <span className="drop-shadow">{clip.likeCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setCommentsOpen(true)}
          aria-label="Comments"
          className="flex flex-col items-center gap-1"
        >
          <CommentIcon className="h-8 w-8 drop-shadow" />
          <span className="drop-shadow">{clip.commentCount}</span>
        </button>
        <button type="button" onClick={share} aria-label="Share" className="flex flex-col items-center gap-1">
          <ShareIcon className="h-7 w-7 drop-shadow" />
          <span className="drop-shadow">Share</span>
        </button>
        {clip.video && (
          <button type="button" onClick={onToggleMute} aria-label={muted ? "Unmute" : "Mute"} className="drop-shadow">
            <MuteIcon muted={muted} className="h-7 w-7" />
          </button>
        )}
        <div className="relative">
          <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-label="More options" className="drop-shadow">
            <MoreIcon className="h-7 w-7" />
          </button>
          {menuOpen && (
            <div className="absolute bottom-full right-0 mb-2 w-44 overflow-hidden rounded-xl bg-b2b-card text-sm text-b2b-ink shadow-lg">
              <Link href={`/profile/${clip.author.id}`} className="block px-4 py-3 hover:bg-b2b-purple/5">
                View profile
              </Link>
              {clip.isMine ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmingDelete(true);
                  }}
                  className="block w-full px-4 py-3 text-left text-red-600 hover:bg-b2b-purple/5"
                >
                  Delete clip
                </button>
              ) : (
                <ReportButton
                  targetType="CLIP"
                  targetId={clip.id}
                  renderTrigger={(open) => (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        open();
                      }}
                      className="block w-full px-4 py-3 text-left text-red-600 hover:bg-b2b-purple/5"
                    >
                      Report clip
                    </button>
                  )}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Author, follow, caption and tags. */}
      <div className="absolute left-4 right-20" style={{ bottom: TAB_BAR_CLEARANCE }}>
        <div className="flex items-center gap-2.5">
          <Link href={`/profile/${clip.author.id}`} className="flex min-w-0 items-center gap-2.5">
            <span className="shrink-0 rounded-full ring-2 ring-white/80">
              <Avatar photo={clip.author.photo} name={clip.author.name} size={34} />
            </span>
            <span className="truncate text-sm font-semibold drop-shadow">{clip.author.name}</span>
          </Link>
          {showFollow && (
            <FollowButton
              key={clip.followStatus}
              targetUserId={clip.author.id}
              initialStatus={clip.followStatus}
              compact
            />
          )}
        </div>
        {clip.caption && (
          <button
            type="button"
            onClick={() => setCaptionOpen((o) => !o)}
            className={`mt-2 block text-left text-sm leading-snug drop-shadow ${captionOpen ? "" : "line-clamp-2"}`}
          >
            {clip.caption}
          </button>
        )}
        {clip.mentions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {clip.mentions.map((m) => (
              <Link
                key={m.id}
                href={`/profile/${m.id}`}
                className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium backdrop-blur hover:bg-white/25"
              >
                @{m.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      {toast && (
        <div className="absolute left-1/2 top-24 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm">{toast}</div>
      )}

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this clip?"
        message="It'll be removed from Clips for everyone. This can't be undone."
        confirmLabel="Delete"
        onConfirm={deleteClip}
        onCancel={() => setConfirmingDelete(false)}
        confirming={deleting}
      />

      {/* Portalled: this feed is its own fixed stacking context, which would
          otherwise trap the popout under the tab bar. */}
      {mounted &&
        createPortal(
          <CommentsPopout
            open={commentsOpen}
            onClose={closeComments}
            title="Comments"
            listUrl={`/api/clips/${clip.id}/comments`}
            postUrl={`/api/clips/${clip.id}/comments`}
            patchUrlFor={(id) => `/api/clip-comments/${id}`}
            deleteUrlFor={(id) => `/api/clip-comments/${id}`}
            reactUrlFor={(id) => `/api/clip-comments/${id}/react`}
            reportTargetType="CLIP_COMMENT"
          />,
          document.body
        )}
    </section>
  );
}
