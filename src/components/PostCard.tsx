"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  WORKOUT_INTENSITY_BADGE_CLASSES,
  WORKOUT_INTENSITY_LABELS,
  WORKOUT_UNIT_LABELS,
  formatTeammateRequest,
  showsSingleBadge,
} from "@/lib/labels";
import type { LevelOption, TeammateRequest, UserStatusOption, WorkoutIntensityOption, WorkoutUnitOption } from "@/lib/validation";
import { Avatar } from "@/components/Avatar";
import { LevelTags } from "@/components/LevelTags";
import { ExpandableImage } from "@/components/ExpandableImage";
import { PostMediaCarousel } from "@/components/PostMediaCarousel";
import { AutoplayVideo } from "@/components/AutoplayVideo";
import { DoubleTapHeart } from "@/components/DoubleTapHeart";
import { useDoubleTap } from "@/lib/useDoubleTap";
import { MentionText } from "@/components/MentionText";
import { MentionTextarea } from "@/components/MentionTextarea";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ProfileMoreMenu } from "@/components/ProfileMoreMenu";
import { CommentActionsMenu } from "@/components/CommentActionsMenu";
import { WorkoutDescriptionToggle } from "@/components/WorkoutDescriptionToggle";
import { ReactionBar } from "@/components/ReactionBar";
import { EmojiPicker } from "@/components/EmojiPicker";
import { SmileyIcon } from "@/components/SmileyIcon";
import { GifPicker } from "@/components/GifPicker";
import { ComposerModal } from "@/components/ComposerModal";
import { ComposerBar } from "@/components/ComposerBar";
import { EditIcon } from "@/components/EditIcon";
import { DeleteIcon } from "@/components/DeleteIcon";
import { EditModal } from "@/components/EditModal";
import { LikeIcon } from "@/components/LikeIcon";
import { CommentIcon } from "@/components/CommentIcon";
import { ShareIcon } from "@/components/ShareIcon";
import { ShareSheet } from "@/components/share/ShareSheet";
import { SaveIcon } from "@/components/SaveIcon";
import { LogThisWodIcon } from "@/components/LogThisWodIcon";
import { formatEventDate } from "@/lib/eventDate";
import { resultHeadline, isPodiumPlace, placeMedal } from "@/lib/eventResults";
import { formatDateTime } from "@/lib/dates";
import type { ReactionSummary } from "@/lib/reactions";
import { readVideoInfo } from "@/lib/readVideoInfo";
import { MAX_VIDEO_SECONDS, MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/media";
import { useVisualViewportBox } from "@/lib/useVisualViewportBox";

export type CommentData = {
  id: string;
  text: string;
  gifUrl: string | null;
  photo: string | null;
  video: string | null;
  videoThumbnail: string | null;
  createdAt: Date;
  author: { id: string; name: string };
  parentId: string | null;
  likeCount: number;
  likedByMe: boolean;
  reactions: ReactionSummary[];
};

export type PostMediaItem = {
  id: string;
  kind: "PHOTO" | "VIDEO";
  url: string;
  thumbnail: string | null;
};

export type PostCardData = {
  // Always the ORIGINAL post's id when this is a share — likes/comments/
  // edit/delete all act on it, exactly as if it weren't shared at all.
  id: string;
  // This feed entry's own row id — the share row's id when it's a share,
  // otherwise the same as `id`. Only used as the list key and to unshare.
  feedItemId: string;
  // Set when this entry is someone's reshare of the original post below.
  sharedBy: {
    id: string;
    name: string;
    photo: string | null;
    levels: LevelOption[];
    affiliateGym: string | null;
    isSingle: boolean | null;
    showSingleBadge: boolean;
    verified: boolean;
    status: UserStatusOption | null;
    sharedAt: Date;
    message: string | null;
  } | null;
  shareCount: number;
  sharedByMe: boolean;
  // False once the original author has turned off post sharing — hides the
  // Share button for anyone who hasn't already shared it.
  canShare: boolean;
  type: "WORKOUT" | "PR" | "UPDATE" | "TEAMMATE_REQUEST" | "EVENT_RESULT";
  contentText: string | null;
  teammateRequests: TeammateRequest[];
  // Legacy single-attachment fields — only ever set on a post created before
  // multi-media support; `media` is what every new post uses (see PostMedia).
  photo: string | null;
  // True when `photo` is a rendered share-card (see Post.isShareCard) rather
  // than a real photo — shown full-aspect, with the linkedWorkout stat
  // block below suppressed since the card already shows that itself.
  isShareCard: boolean;
  video: string | null;
  videoThumbnail: string | null;
  gifUrl: string | null;
  media: PostMediaItem[];
  createdAt: Date;
  isOwner: boolean;
  author: {
    id: string;
    name: string;
    photo: string | null;
    levels: LevelOption[];
    affiliateGym: string | null;
    isSingle: boolean | null;
    showSingleBadge: boolean;
    verified: boolean;
    status: UserStatusOption | null;
  };
  linkedWorkout: {
    wodName: string;
    score: string | null;
    rounds: number | null;
    reps: number | null;
    unit: WorkoutUnitOption;
    intensity: WorkoutIntensityOption;
    description: string | null;
  } | null;
  linkedEvent: {
    id: string;
    name: string;
    date: Date;
    endDate: Date | null;
    isOnline: boolean;
    location: string | null;
    photo: string | null;
    // Other attendees besides whoever made this post — that's already
    // implied by the post itself, so repeating them here would be
    // redundant (see toPostCardData, which excludes the author).
    attendees: { id: string; name: string; photo: string | null }[];
    attendeeCount: number;
  } | null;
  linkedEventWorkout: {
    id: string;
    number: number;
    title: string;
    workout: string | null;
    standards: string | null;
    workflow: string | null;
    eventId: string;
    event: { name: string };
  } | null;
  linkedResult: {
    id: string;
    placementType: "EXACT" | "COMPLETED";
    place: number | null;
    totalCompetitors: number | null;
    division: string | null;
    note: string | null;
    event: { id: string; name: string; photo: string | null; location: string | null; isOnline: boolean };
    team: { id: string; name: string; members: { id: string; name: string; photo: string | null }[] } | null;
    freeformTeammateNames: string[];
  } | null;
  likeCount: number;
  likedByMe: boolean;
  reactions: ReactionSummary[];
  savedByMe: boolean;
  comments: CommentData[];
};

const MEDIA_ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime";

export function PostCard({
  post,
  currentUserId,
  highlightPostId,
  highlightCommentId,
}: {
  post: PostCardData;
  currentUserId: string;
  /** Set when arriving from a notification link (see /feed?post=&comment=) to scroll straight to the relevant post/comment. */
  highlightPostId?: string;
  highlightCommentId?: string;
}) {
  const router = useRouter();
  const isPb = post.type === "PR";
  const containerRef = useRef<HTMLDivElement>(null);
  // The card's main header shows whoever shared it (like an ordinary post
  // from them), falling back to the original author when it isn't a share.
  const headerUser = post.sharedBy ?? post.author;

  const [liked, setLiked] = useState(post.likedByMe);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [likeBusy, setLikeBusy] = useState(false);
  const [showGifHeart, setShowGifHeart] = useState(false);
  const gifHeartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showBodyHeart, setShowBodyHeart] = useState(false);
  const bodyHeartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (gifHeartTimer.current) clearTimeout(gifHeartTimer.current);
    if (bodyHeartTimer.current) clearTimeout(bodyHeartTimer.current);
  }, []);

  // A post with no photo/video/GIF has no media to double-tap, but Boxmate-
  // style workout posts (and plain text posts) are still worth being able
  // to double-tap-to-like somewhere — so the whole body between the header
  // and the action icons becomes the tap target instead, same gesture.
  const hasMedia = Boolean(post.gifUrl) || post.media.length > 0 || Boolean(post.photo) || Boolean(post.video);

  const [postReactions, setPostReactions] = useState(post.reactions);
  const [postReactionPickerOpen, setPostReactionPickerOpen] = useState(false);

  const [saved, setSaved] = useState(post.savedByMe);
  const [saveBusy, setSaveBusy] = useState(false);

  const [shared, setShared] = useState(post.sharedByMe);
  const [shareCount, setShareCount] = useState(post.shareCount);
  const [shareBusy, setShareBusy] = useState(false);
  const [unsharing, setUnsharing] = useState(false);
  const [composingShare, setComposingShare] = useState(false);
  const composingShareViewport = useVisualViewportBox(composingShare);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareMessageDraft, setShareMessageDraft] = useState("");
  const [shareMessage, setShareMessage] = useState(post.sharedBy?.message ?? null);
  const [editingShareMessage, setEditingShareMessage] = useState(false);
  const [editShareMessageText, setEditShareMessageText] = useState("");
  const [shareMessageSaving, setShareMessageSaving] = useState(false);

  const [showComments, setShowComments] = useState(false);
  const [flashCommentId, setFlashCommentId] = useState<string | null>(null);
  const [popped, setPopped] = useState(false);
  const [comments, setComments] = useState(post.comments);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState("");
  const [commentSaving, setCommentSaving] = useState(false);
  const [busyLikeIds, setBusyLikeIds] = useState<Set<string>>(new Set());
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [commentComposerOpen, setCommentComposerOpen] = useState(false);
  const [commentGifPickerOpen, setCommentGifPickerOpen] = useState(false);
  const [commentMediaError, setCommentMediaError] = useState<string | null>(null);
  const commentMediaInputRef = useRef<HTMLInputElement>(null);
  const [commentDeleteTargetId, setCommentDeleteTargetId] = useState<string | null>(null);
  const [commentDeleting, setCommentDeleting] = useState(false);
  const [replyGifPickerOpen, setReplyGifPickerOpen] = useState(false);
  const [replyMediaError, setReplyMediaError] = useState<string | null>(null);
  const replyMediaInputRef = useRef<HTMLInputElement>(null);

  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmUnshareOpen, setConfirmUnshareOpen] = useState(false);
  const [editingPost, setEditingPost] = useState(false);
  const [editPostText, setEditPostText] = useState(post.contentText ?? "");
  const [contentText, setContentText] = useState(post.contentText);
  const [postSaving, setPostSaving] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  // Arrived from a notification link — pop this post out above a blurred
  // backdrop (dismissed by tapping the backdrop) and, if there's a specific
  // comment, expand and flash it too — so it's unmistakable which post (and
  // which comment) the notification was about.
  useEffect(() => {
    if (highlightPostId !== post.id) return;
    setPopped(true);
    if (highlightCommentId) {
      setShowComments(true);
      setFlashCommentId(highlightCommentId);
    }
    // Only ever run for the initial page load this link landed on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!showComments || !flashCommentId) return;
    const el = document.getElementById(`comment-${flashCommentId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setFlashCommentId(null), 2500);
    return () => clearTimeout(timer);
  }, [showComments, flashCommentId]);

  async function toggleLike() {
    if (likeBusy) return;
    setLikeBusy(true);
    const res = await fetch(`/api/posts/${post.id}/like`, { method: "POST" });
    setLikeBusy(false);
    if (res.ok) {
      const body = await res.json();
      setLiked(body.liked);
      setLikeCount(body.count);
    }
  }

  // Double-tapping media only ever likes, same as Instagram — never
  // unlikes an already-liked post, so repeat double-taps just replay the
  // heart animation for feedback without touching the like itself.
  function likeFromDoubleTap() {
    if (!liked) toggleLike();
  }

  function handleGifDoubleTap() {
    likeFromDoubleTap();
    setShowGifHeart(false);
    requestAnimationFrame(() => {
      setShowGifHeart(true);
      if (gifHeartTimer.current) clearTimeout(gifHeartTimer.current);
      gifHeartTimer.current = setTimeout(() => setShowGifHeart(false), 700);
    });
  }

  const handleGifClick = useDoubleTap(handleGifDoubleTap);

  function handleBodyDoubleTap() {
    likeFromDoubleTap();
    setShowBodyHeart(false);
    requestAnimationFrame(() => {
      setShowBodyHeart(true);
      if (bodyHeartTimer.current) clearTimeout(bodyHeartTimer.current);
      bodyHeartTimer.current = setTimeout(() => setShowBodyHeart(false), 700);
    });
  }

  // No onSingleTap here on purpose — inner links/buttons (the description
  // toggle, Log-this-WOD, @mentions) already fire their own onClick the
  // instant they're tapped via normal event bubbling, same as if this
  // wrapper didn't exist; this only ever adds a reaction to a *second*
  // click landing anywhere in the body within the window, never delays or
  // replaces the first one.
  const handleBodyClick = useDoubleTap(handleBodyDoubleTap);

  async function togglePostReaction(emoji: string) {
    const res = await fetch(`/api/posts/${post.id}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (!res.ok) return;
    const body: { emoji: string; reacted: boolean; reactions: { emoji: string; count: number }[] } =
      await res.json();
    setPostReactions((prev) => {
      const prevByEmoji = new Map(prev.map((r) => [r.emoji, r.reactedByMe]));
      return body.reactions.map((r) => ({
        emoji: r.emoji,
        count: r.count,
        reactedByMe: r.emoji === body.emoji ? body.reacted : (prevByEmoji.get(r.emoji) ?? false),
      }));
    });
  }

  async function toggleSave() {
    if (saveBusy) return;
    setSaveBusy(true);
    const res = await fetch(`/api/posts/${post.id}/save`, { method: "POST" });
    setSaveBusy(false);
    if (res.ok) {
      const body = await res.json();
      setSaved(body.saved);
    }
  }

  function openShareComposer() {
    setShareMessageDraft("");
    setComposingShare(true);
  }

  async function submitShare() {
    if (shareBusy) return;
    setShareBusy(true);
    const res = await fetch(`/api/posts/${post.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: shareMessageDraft }),
    });
    setShareBusy(false);
    if (res.ok) {
      const body = await res.json();
      setShared(body.shared);
      setShareCount(body.count);
      setShareMessage(shareMessageDraft.trim() || null);
      setComposingShare(false);
      router.refresh();
    }
  }

  async function unshareNow() {
    if (shareBusy) return;
    setShareBusy(true);
    const res = await fetch(`/api/posts/${post.id}/share`, { method: "POST" });
    setShareBusy(false);
    if (res.ok) {
      const body = await res.json();
      setShared(body.shared);
      setShareCount(body.count);
      router.refresh();
    }
  }

  function startEditShareMessage() {
    setEditShareMessageText(shareMessage ?? "");
    setEditingShareMessage(true);
  }

  async function submitEditShareMessage(value: string) {
    setShareMessageSaving(true);
    const res = await fetch(`/api/posts/${post.feedItemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentText: value }),
    });
    setShareMessageSaving(false);
    if (res.ok) {
      setShareMessage(value.trim() ? value : null);
      setEditingShareMessage(false);
    }
  }

  async function confirmUnshare() {
    setUnsharing(true);
    const res = await fetch(`/api/posts/${post.feedItemId}`, { method: "DELETE" });
    setUnsharing(false);
    setConfirmUnshareOpen(false);
    if (res.ok) router.refresh();
  }

  async function toggleCommentLike(commentId: string) {
    if (busyLikeIds.has(commentId)) return;
    setBusyLikeIds((prev) => new Set(prev).add(commentId));
    const res = await fetch(`/api/comments/${commentId}/like`, { method: "POST" });
    setBusyLikeIds((prev) => {
      const next = new Set(prev);
      next.delete(commentId);
      return next;
    });
    if (res.ok) {
      const body = await res.json();
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, likedByMe: body.liked, likeCount: body.count } : c))
      );
    }
  }

  async function submitComment() {
    if (!commentText.trim() || commentBusy) return;
    setCommentBusy(true);
    const res = await fetch(`/api/posts/${post.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: commentText }),
    });
    setCommentBusy(false);
    if (res.ok) {
      const body = await res.json();
      setComments((prev) => [...prev, body.comment]);
      setCommentText("");
      setCommentComposerOpen(false);
    }
  }

  function startReply(commentId: string) {
    setReplyingToId((prev) => (prev === commentId ? null : commentId));
    setReplyText("");
    setReplyMediaError(null);
  }

  async function submitReply(parentId: string) {
    if (!replyText.trim() || replyBusy) return;
    setReplyBusy(true);
    const res = await fetch(`/api/posts/${post.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: replyText, parentId }),
    });
    setReplyBusy(false);
    if (res.ok) {
      const body = await res.json();
      setComments((prev) => [...prev, body.comment]);
      setReplyText("");
      setReplyingToId(null);
    }
  }

  function startEditComment(id: string, text: string) {
    setEditingCommentId(id);
    setEditCommentText(text);
  }

  async function submitEditComment(id: string, value: string) {
    if (!value.trim() || commentSaving) return;
    setCommentSaving(true);
    const res = await fetch(`/api/comments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: value }),
    });
    setCommentSaving(false);
    if (res.ok) {
      setComments((prev) => prev.map((c) => (c.id === id ? { ...c, text: value } : c)));
      setEditingCommentId(null);
    }
  }

  async function confirmCommentDelete() {
    if (!commentDeleteTargetId) return;
    setCommentDeleting(true);
    const res = await fetch(`/api/comments/${commentDeleteTargetId}`, { method: "DELETE" });
    setCommentDeleting(false);
    if (res.ok) {
      // Deleting cascades to its own replies server-side — drop both locally.
      setComments((prev) =>
        prev.filter((c) => c.id !== commentDeleteTargetId && c.parentId !== commentDeleteTargetId)
      );
    }
    setCommentDeleteTargetId(null);
  }

  async function sendCommentGif(gifUrl: string) {
    setCommentGifPickerOpen(false);
    const res = await fetch(`/api/posts/${post.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gifUrl }),
    });
    if (res.ok) {
      const body = await res.json();
      setComments((prev) => [...prev, body.comment]);
      setCommentComposerOpen(false);
    }
  }

  async function sendReplyGif(parentId: string, gifUrl: string) {
    setReplyGifPickerOpen(false);
    const res = await fetch(`/api/posts/${post.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gifUrl, parentId }),
    });
    if (res.ok) {
      const body = await res.json();
      setComments((prev) => [...prev, body.comment]);
      setReplyingToId(null);
    }
  }

  async function handleCommentMediaChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || commentBusy) return;

    setCommentMediaError(null);
    const formData = new FormData();
    formData.set("text", commentText);
    const isVideo = file.type.startsWith("video/");

    if (isVideo) {
      let info;
      try {
        info = await readVideoInfo(file);
      } catch {
        info = null;
      }
      if (info && info.duration > MAX_VIDEO_SECONDS + 0.5) {
        setCommentMediaError(`Videos must be ${MAX_VIDEO_SECONDS} seconds or under (this one is ${Math.round(info.duration)}s)`);
        return;
      }
      formData.set("video", file);
      if (info?.thumbnail) formData.set("thumbnail", info.thumbnail, "thumbnail.jpg");
    } else {
      if (file.size > MAX_PHOTO_BYTES) {
        setCommentMediaError(`Photo must be smaller than ${MAX_PHOTO_MB}MB`);
        return;
      }
      formData.set("photo", file);
    }

    setCommentBusy(true);
    const res = await fetch(`/api/posts/${post.id}/comments`, { method: "POST", body: formData });
    setCommentBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setCommentMediaError(body.error ?? "Couldn't post that. Please try again.");
      return;
    }
    const body = await res.json();
    setComments((prev) => [...prev, body.comment]);
    setCommentText("");
    setCommentComposerOpen(false);
  }

  async function handleReplyMediaChange(parentId: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || replyBusy) return;

    setReplyMediaError(null);
    const formData = new FormData();
    formData.set("text", replyText);
    formData.set("parentId", parentId);
    const isVideo = file.type.startsWith("video/");

    if (isVideo) {
      let info;
      try {
        info = await readVideoInfo(file);
      } catch {
        info = null;
      }
      if (info && info.duration > MAX_VIDEO_SECONDS + 0.5) {
        setReplyMediaError(`Videos must be ${MAX_VIDEO_SECONDS} seconds or under (this one is ${Math.round(info.duration)}s)`);
        return;
      }
      formData.set("video", file);
      if (info?.thumbnail) formData.set("thumbnail", info.thumbnail, "thumbnail.jpg");
    } else {
      if (file.size > MAX_PHOTO_BYTES) {
        setReplyMediaError(`Photo must be smaller than ${MAX_PHOTO_MB}MB`);
        return;
      }
      formData.set("photo", file);
    }

    setReplyBusy(true);
    const res = await fetch(`/api/posts/${post.id}/comments`, { method: "POST", body: formData });
    setReplyBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setReplyMediaError(body.error ?? "Couldn't post that. Please try again.");
      return;
    }
    const body = await res.json();
    setComments((prev) => [...prev, body.comment]);
    setReplyText("");
    setReplyingToId(null);
  }

  async function toggleCommentReaction(commentId: string, emoji: string) {
    const res = await fetch(`/api/comments/${commentId}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (!res.ok) return;
    const body: { emoji: string; reacted: boolean; reactions: { emoji: string; count: number }[] } =
      await res.json();
    setComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        const prevByEmoji = new Map(c.reactions.map((r) => [r.emoji, r.reactedByMe]));
        return {
          ...c,
          reactions: body.reactions.map((r) => ({
            emoji: r.emoji,
            count: r.count,
            reactedByMe: r.emoji === body.emoji ? body.reacted : (prevByEmoji.get(r.emoji) ?? false),
          })),
        };
      })
    );
  }

  async function confirmDelete() {
    setDeleting(true);
    const res = await fetch(`/api/posts/${post.id}`, { method: "DELETE" });
    setDeleting(false);
    setConfirmDeleteOpen(false);
    if (res.ok) router.refresh();
  }

  async function submitEditPost(value: string) {
    setPostSaving(true);
    setPostError(null);
    const res = await fetch(`/api/posts/${post.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentText: value }),
    });
    setPostSaving(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setPostError(body.error ?? "Something went wrong. Please try again.");
      return;
    }
    setContentText(value.trim() ? value : null);
    setEditingPost(false);
  }

  const repliesByParent = new Map<string, CommentData[]>();
  for (const c of comments) {
    if (!c.parentId) continue;
    const list = repliesByParent.get(c.parentId) ?? [];
    list.push(c);
    repliesByParent.set(c.parentId, list);
  }
  const topLevelComments = comments.filter((c) => !c.parentId);

  function renderComment(comment: CommentData, depth: number) {
    const isEditing = editingCommentId === comment.id;
    const isReplying = replyingToId === comment.id;
    const replies = repliesByParent.get(comment.id) ?? [];

    return (
      <div
        key={comment.id}
        id={`comment-${comment.id}`}
        className={`flex flex-col gap-1 rounded-lg transition-colors duration-1000 ${
          flashCommentId === comment.id ? "bg-yellow-100" : ""
        }`}
        style={{ marginLeft: depth * 20 }}
      >
        {isEditing && (
          <EditModal
            title="Edit comment"
            initialValue={editCommentText}
            saving={commentSaving}
            onSave={(value) => submitEditComment(comment.id, value)}
            onClose={() => setEditingCommentId(null)}
          />
        )}
        {!isEditing && (
          <div className="text-sm">
            <p className="break-words">
              <span className="font-semibold">{comment.author.name}</span>{" "}
              {comment.text && <MentionText text={comment.text} className="text-b2b-ink/80" />}
            </p>
            {comment.gifUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- external, unsized GIF from Tenor
              <img src={comment.gifUrl} alt="" className="mt-1 max-h-48 rounded-lg object-cover" />
            )}
            {comment.video && (
              <video
                src={comment.video}
                controls
                poster={comment.videoThumbnail ?? undefined}
                className="mt-1 max-h-64 w-full rounded-lg"
              />
            )}
            {comment.photo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={comment.photo} alt="" className="mt-1 max-h-64 w-full rounded-lg object-cover" />
            )}
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-b2b-ink/50">
              <button
                type="button"
                onClick={() => toggleCommentLike(comment.id)}
                aria-label={comment.likedByMe ? "Unlike" : "Like"}
                className={`flex items-center gap-1 ${comment.likedByMe ? "font-medium text-b2b-pink" : "hover:text-b2b-pink"}`}
              >
                <LikeIcon className="h-3.5 w-3.5" filled={comment.likedByMe} />
                {comment.likeCount > 0 && comment.likeCount}
              </button>
              <ReactionBar reactions={comment.reactions} onToggle={(emoji) => toggleCommentReaction(comment.id, emoji)} />
              <button type="button" onClick={() => startReply(comment.id)} className="hover:underline">
                Reply
              </button>
              {comment.author.id === currentUserId ? (
                <>
                  {!comment.gifUrl && !comment.photo && !comment.video && (
                    <button
                      type="button"
                      onClick={() => startEditComment(comment.id, comment.text)}
                      aria-label="Edit"
                      className="text-b2b-pink hover:text-b2b-pink-dark"
                    >
                      <EditIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCommentDeleteTargetId(comment.id)}
                    aria-label="Delete"
                    className="text-b2b-ink/60 hover:text-red-600"
                  >
                    <DeleteIcon className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <CommentActionsMenu targetType="COMMENT" targetId={comment.id} />
              )}
            </div>
          </div>
        )}

        <input
          ref={replyMediaInputRef}
          type="file"
          accept={MEDIA_ACCEPT}
          onChange={(e) => handleReplyMediaChange(comment.id, e)}
          className="hidden"
        />
        <ComposerModal
          open={isReplying}
          onClose={() => setReplyingToId(null)}
          title={`Reply to ${comment.author.name}`}
          value={replyText}
          onChange={setReplyText}
          onSubmit={() => submitReply(comment.id)}
          submitting={replyBusy}
          submitLabel="Reply"
          placeholder={`Reply to ${comment.author.name}...`}
          error={replyMediaError}
          attachmentItems={[
            { key: "media", label: "📷 Photo / Video", onClick: () => replyMediaInputRef.current?.click() },
            { key: "gif", label: "GIF", onClick: () => setReplyGifPickerOpen(true) },
          ]}
          gifPicker={
            replyGifPickerOpen && (
              <GifPicker
                onSelect={(url) => sendReplyGif(comment.id, url)}
                onClose={() => setReplyGifPickerOpen(false)}
              />
            )
          }
        />

        {replies.map((reply) => renderComment(reply, depth + 1))}
      </div>
    );
  }

  return (
    <>
      {popped && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
          onClick={() => setPopped(false)}
        />
      )}
      <div
        className={
          popped
            ? "fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2"
            : "contents"
        }
      >
      {popped && (
        <button
          type="button"
          onClick={() => setPopped(false)}
          aria-label="Close"
          className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-b2b-ink text-lg text-b2b-bg shadow hover:bg-b2b-ink/80"
        >
          ×
        </button>
      )}
      <div
        ref={containerRef}
        id={`post-${post.feedItemId}`}
        className={`${
          popped
            ? `bg-b2b-card rounded-xl border p-4 ${
                isPb
                  ? "border-yellow-400 shadow-[0_0_0_1px_rgba(240,192,32,0.35),0_8px_20px_-12px_rgba(240,192,32,0.6)]"
                  : "border-b2b-purple/10"
              }`
            : // An ordinary, inline post: no rounded box of its own, but it
              // still sits on the same white content surface as the rest of
              // the feed (not the beige page chrome) — a clear, visible
              // divider plus a bit of bottom breathing room is what marks
              // where one post ends and the next begins, Instagram-style,
              // rather than every post being its own bordered card. A PB
              // still gets picked out, just as a gold divider instead of a
              // glowing box (there's no box left to glow).
              `bg-b2b-bg border-b-2 pb-3 ${isPb ? "border-yellow-400" : "border-b2b-purple/20"}`
        } ${popped ? "max-h-[85vh] overflow-y-auto shadow-2xl" : ""}`}
      >
      {/* A shared post looks like an ordinary post from whoever shared it —
          their photo/name up top, their message as the body — flush and
          edge-to-edge same as any other post, exactly like Georgia sharing
          your post should look. The original is embedded below their
          message, set off with a left accent bar + indent (not a full box)
          rather than Facebook's card-in-a-card, so it still reads as
          "quoted" without going back to a bordered box. The
          notification-popped floating view (see `popped` below) keeps
          today's fully-boxed treatment throughout regardless of sharedBy —
          a flush, borderless post floating alone over a backdrop would look
          visually incomplete there. */}
      <div className={`flex items-start justify-between gap-3 ${popped ? "" : "px-3 pt-3"}`}>
        {!post.sharedBy && post.linkedResult?.team ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex shrink-0">
              {post.linkedResult.team.members.map((m, i) => (
                <div key={m.id} className={i > 0 ? "-ml-2.5 ring-2 ring-b2b-card rounded-full" : "rounded-full"}>
                  <Avatar photo={m.photo} name={m.name} size={32} />
                </div>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <span className="break-words text-sm font-semibold">Team {post.linkedResult.team.name}</span>
              <p className="truncate text-xs text-b2b-ink/40">
                {post.linkedResult.team.members.map((m) => m.name.split(" ")[0]).join(", ")}
                {" · "}
                {formatDateTime(post.createdAt)}
              </p>
            </div>
          </div>
        ) : (
          <Link href={`/profile/${headerUser.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
            <Avatar
              photo={headerUser.photo}
              name={headerUser.name}
              size={popped ? 40 : 32}
              showSingleBadge={showsSingleBadge(headerUser)}
              verified={headerUser.verified}
              status={headerUser.status}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="break-words text-sm font-semibold hover:underline">{headerUser.name}</span>
                <LevelTags levels={headerUser.levels} />
                {!post.sharedBy && isPb && <span className="shrink-0 text-sm font-semibold text-yellow-600">★ PB</span>}
              </div>
              <p className="truncate text-xs text-b2b-ink/40">
                {headerUser.affiliateGym && `${headerUser.affiliateGym} · `}
                {formatDateTime(post.sharedBy ? post.sharedBy.sharedAt : post.createdAt)}
              </p>
            </div>
          </Link>
        )}
        {post.sharedBy ? (
          post.sharedBy.id === currentUserId && (
            <div className="flex shrink-0 items-center gap-3">
              <button type="button" onClick={startEditShareMessage} aria-label="Edit" className="text-b2b-pink hover:text-b2b-pink-dark">
                <EditIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmUnshareOpen(true)}
                className="text-xs text-red-600 hover:underline"
              >
                Unshare
              </button>
            </div>
          )
        ) : post.isOwner ? (
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditPostText(contentText ?? "");
                setPostError(null);
                setEditingPost(true);
              }}
              aria-label="Edit"
              className="text-b2b-pink hover:text-b2b-pink-dark"
            >
              <EditIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              aria-label="Delete"
              className="text-red-600 hover:text-red-700"
            >
              <DeleteIcon className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <ProfileMoreMenu
            targetUserId={headerUser.id}
            targetName={headerUser.name}
            initialBlocked={false}
            initialMuted={false}
            reportTargetType="POST"
            reportTargetId={post.id}
          />
        )}
      </div>

      <div className="relative" onClick={hasMedia ? undefined : handleBodyClick}>
      {post.sharedBy && editingShareMessage && (
        <EditModal
          title="Edit share message"
          initialValue={editShareMessageText}
          placeholder="Say something about this..."
          saving={shareMessageSaving}
          onSave={submitEditShareMessage}
          onClose={() => setEditingShareMessage(false)}
        />
      )}
      {post.sharedBy && !editingShareMessage && shareMessage && (
        <p
          className={`whitespace-pre-wrap break-words text-b2b-ink ${popped ? "mt-2" : "mt-1 px-3 text-sm"}`}
        >
          <MentionText text={shareMessage} />
        </p>
      )}

      <div
        className={
          post.sharedBy
            ? popped
              ? "mt-3 rounded-lg border border-b2b-purple/10 bg-b2b-bg p-3"
              : "mt-3 mx-3 border-l-[3px] border-b2b-pink/60 pl-3"
            : ""
        }
      >
        {post.sharedBy && (
          <div className="mb-2 flex items-start justify-between gap-2">
            <Link href={`/profile/${post.author.id}`} className="flex min-w-0 flex-1 items-center gap-2">
              <Avatar
                photo={post.author.photo}
                name={post.author.name}
                size={28}
                showSingleBadge={showsSingleBadge(post.author)}
                verified={post.author.verified}
              />
              <div className="min-w-0 flex-1">
                <span className="break-words text-sm font-semibold hover:underline">{post.author.name}</span>
                <p className="truncate text-xs text-b2b-ink/40">{formatDateTime(post.createdAt)}</p>
              </div>
            </Link>
            {post.isOwner ? (
              <div className="flex shrink-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setEditPostText(contentText ?? "");
                    setPostError(null);
                    setEditingPost(true);
                  }}
                  aria-label="Edit"
                  className="text-b2b-pink hover:text-b2b-pink-dark"
                >
                  <EditIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  aria-label="Delete"
                  className="text-red-600 hover:text-red-700"
                >
                  <DeleteIcon className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <ProfileMoreMenu
                targetUserId={post.author.id}
                targetName={post.author.name}
                initialBlocked={false}
                initialMuted={false}
                reportTargetType="POST"
                reportTargetId={post.id}
              />
            )}
          </div>
        )}

        {/* Caption comes before any media/linked content for an ordinary
            post — text first, same as a workout post's own comments/notes
            (see below), rather than Instagram's media-then-caption order.
            A linked workout shows its own caption inside its own block
            instead (between the description toggle and the score), so it
            isn't duplicated here. */}
        {!post.linkedWorkout && !editingPost && !post.sharedBy && !popped && contentText && (
          <p className="mb-2 mt-1 px-3 text-sm text-b2b-ink whitespace-pre-wrap break-words">
            <MentionText text={contentText} />
          </p>
        )}

        {post.linkedWorkout && (
          <div className={post.sharedBy ? "" : popped ? "mt-3" : "mt-3 px-3"}>
            {/* The rendered share-card image already shows the WOD name,
                score and intensity itself (see FeedPostA/FeedPostC in
                shareCards/templates.tsx) — repeating all of that here would
                just double it up, so a share-card post skips straight to
                the description. Reshares and the notification-popped view
                keep today's title+score bundled in one boxed card
                (unchanged). An ordinary post instead folds the WOD name
                right into the result itself — "Posted 4:12 for FRAN" —
                Boxmate-style, rather than a separate title line sitting
                above a big lonely number. */}
            {!post.isShareCard && (post.sharedBy || popped) && (
              <div className="rounded-xl border border-b2b-purple/10 bg-b2b-bg px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-xs font-semibold uppercase tracking-wide text-b2b-ink/40">
                    {post.linkedWorkout.wodName}
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                      href={`/workouts/new?${new URLSearchParams({
                        wodName: post.linkedWorkout.wodName,
                        description: post.linkedWorkout.description ?? "",
                      })}`}
                      aria-label="Log this WOD"
                      title="Log this WOD"
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-b2b-pink/30 bg-b2b-pink/5 text-b2b-pink hover:bg-b2b-pink/15"
                    >
                      <LogThisWodIcon className="h-3.5 w-3.5" />
                    </Link>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${WORKOUT_INTENSITY_BADGE_CLASSES[post.linkedWorkout.intensity]}`}
                    >
                      {WORKOUT_INTENSITY_LABELS[post.linkedWorkout.intensity]}
                    </span>
                  </div>
                </div>

                {post.linkedWorkout.unit === "ROUNDS_REPS" ? (
                  <div className="mt-2.5 flex divide-x divide-b2b-purple/10">
                    <div className="flex-1 pr-4">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-b2b-ink/40">Rounds</p>
                      <p className="font-display text-2xl leading-none text-b2b-ink">{post.linkedWorkout.rounds}</p>
                    </div>
                    <div className="flex-1 pl-4">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-b2b-ink/40">Reps</p>
                      <p className="font-display text-2xl leading-none text-b2b-ink">{post.linkedWorkout.reps}</p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-b2b-ink/40">
                      {WORKOUT_UNIT_LABELS[post.linkedWorkout.unit]}
                    </p>
                    <p className="font-display text-3xl leading-none text-b2b-ink">{post.linkedWorkout.score}</p>
                  </div>
                )}
              </div>
            )}

            {!post.isShareCard && !post.sharedBy && !popped && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-b2b-ink">
                  Posted{" "}
                  <span className="font-display text-2xl text-b2b-pink-dark">
                    {post.linkedWorkout.unit === "ROUNDS_REPS"
                      ? `${post.linkedWorkout.rounds}+${post.linkedWorkout.reps}`
                      : post.linkedWorkout.score}
                  </span>{" "}
                  for <span className="font-semibold uppercase tracking-wide">{post.linkedWorkout.wodName}</span>
                </p>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${WORKOUT_INTENSITY_BADGE_CLASSES[post.linkedWorkout.intensity]}`}
                >
                  {WORKOUT_INTENSITY_LABELS[post.linkedWorkout.intensity]}
                </span>
                <Link
                  href={`/workouts/new?${new URLSearchParams({
                    wodName: post.linkedWorkout.wodName,
                    description: post.linkedWorkout.description ?? "",
                  })}`}
                  aria-label="Log this WOD"
                  title="Log this WOD"
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-b2b-pink/30 bg-b2b-pink/5 text-b2b-pink hover:bg-b2b-pink/15"
                >
                  <LogThisWodIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {(post.sharedBy || popped) && post.linkedWorkout.description && (
              <WorkoutDescriptionToggle description={post.linkedWorkout.description} />
            )}
            {!post.sharedBy && !popped && !editingPost && post.linkedWorkout.description && (
              <WorkoutDescriptionToggle description={post.linkedWorkout.description} />
            )}
            {!post.sharedBy && !popped && !editingPost && contentText && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-b2b-ink">
                <MentionText text={contentText} />
              </p>
            )}
          </div>
        )}

        {post.linkedEventWorkout && (
          <div className={post.sharedBy ? "" : popped ? "mt-3" : "mt-3 px-3"}>
            <Link
              href={`/events/${post.linkedEventWorkout.eventId}/workouts/${post.linkedEventWorkout.number}`}
              className="block rounded-xl border border-b2b-purple/10 bg-b2b-bg px-4 py-3 hover:border-b2b-pink/30"
            >
              <p className="truncate text-xs font-semibold uppercase tracking-wide text-b2b-ink/40">
                {post.linkedEventWorkout.event.name} · Workout {post.linkedEventWorkout.number}
              </p>
              <p className="mt-1 font-display text-lg leading-none text-b2b-ink">
                {post.linkedEventWorkout.title}
              </p>
              {post.linkedEventWorkout.workout && (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-b2b-ink/70">
                  {post.linkedEventWorkout.workout}
                </p>
              )}
            </Link>
          </div>
        )}

        {post.linkedResult && (
          <div className={post.sharedBy ? "" : popped ? "mt-3" : "mt-3 px-3"}>
            <Link
              href={`/events/${post.linkedResult.event.id}/results`}
              className="relative block h-48 overflow-hidden rounded-xl"
            >
              {post.linkedResult.event.photo ? (
                <Image
                  src={post.linkedResult.event.photo}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 100vw, 600px"
                  className="object-cover"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-b2b-ink to-b2b-purple-dark" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
              <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-b2b-pink px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white">
                {placeMedal(post.linkedResult.place) ?? "🏆"} Result
              </span>
              <div className="absolute inset-x-3 bottom-2.5 text-white">
                <p className="font-display text-3xl leading-none">{resultHeadline(post.linkedResult)}</p>
                {post.linkedResult.placementType === "EXACT" &&
                  post.linkedResult.place != null &&
                  post.linkedResult.totalCompetitors != null &&
                  !isPodiumPlace(post.linkedResult.place) && (
                    <p className="mt-0.5 text-[11px] font-semibold text-white/65">
                      of {post.linkedResult.totalCompetitors} competitors
                    </p>
                  )}
                <p className="mt-1.5 text-sm font-semibold">{post.linkedResult.event.name}</p>
                <p className="text-xs text-white/75">
                  {post.linkedResult.division && `${post.linkedResult.division} · `}
                  {post.linkedResult.event.isOnline ? "Online" : post.linkedResult.event.location}
                </p>
              </div>
            </Link>
            {(post.linkedResult.freeformTeammateNames.length > 0 || post.linkedResult.note) && (
              <p className="mt-2 text-sm text-b2b-ink">
                {post.linkedResult.note}
                {post.linkedResult.freeformTeammateNames.length > 0 && (
                  <span className="text-b2b-ink/50">
                    {post.linkedResult.note && " — "}
                    with {post.linkedResult.freeformTeammateNames.join(", ")}
                  </span>
                )}
              </p>
            )}
          </div>
        )}

        {post.linkedEvent && post.type !== "TEAMMATE_REQUEST" && (
          <div className={post.sharedBy ? "" : popped ? "mt-3" : "mt-3 px-3"}>
            <Link
              href={`/events/${post.linkedEvent.id}`}
              className="flex gap-3 rounded-xl border border-b2b-pink/30 bg-b2b-pink/[0.06] p-3 hover:bg-b2b-pink/10"
            >
              {post.linkedEvent.photo ? (
                <Image
                  src={post.linkedEvent.photo}
                  alt=""
                  width={72}
                  height={88}
                  className="h-[88px] w-[72px] shrink-0 rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-[88px] w-[72px] shrink-0 items-center justify-center rounded-lg bg-b2b-pink/15 text-2xl">
                  🏆
                </div>
              )}
              <div className="flex min-w-0 flex-col justify-center">
                <span className="self-start text-[10px] font-extrabold uppercase tracking-wide text-b2b-pink-dark">
                  🏆 Attending
                </span>
                <p className="mt-1 truncate text-base font-extrabold leading-tight text-b2b-ink">
                  {post.linkedEvent.name}
                </p>
                <p className="mt-1 text-xs leading-snug text-b2b-ink/60">
                  {formatEventDate(post.linkedEvent)}
                  <br />
                  {post.linkedEvent.isOnline ? "Online" : post.linkedEvent.location}
                </p>
              </div>
            </Link>

            {post.linkedEvent.attendees.length > 0 && (
              <div className="mt-2 flex items-center gap-2">
                <div className="flex">
                  {post.linkedEvent.attendees.map((a, i) => (
                    <div key={a.id} className={`rounded-full ring-2 ring-b2b-card ${i > 0 ? "-ml-2" : ""}`}>
                      <Avatar photo={a.photo} name={a.name} size={20} />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-b2b-ink/50">
                  {post.linkedEvent.attendees.map((a) => a.name.split(" ")[0]).join(", ")}
                  {post.linkedEvent.attendeeCount > 0 &&
                    ` +${post.linkedEvent.attendeeCount} ${post.linkedEvent.attendeeCount === 1 ? "other" : "others"}`}{" "}
                  attending
                </p>
              </div>
            )}
          </div>
        )}

        {post.type === "TEAMMATE_REQUEST" && post.teammateRequests.length > 0 && (
          <div
            className={`flex flex-col items-start gap-1 ${post.sharedBy ? "" : popped ? "mt-3" : "mt-3 px-3"}`}
          >
            {post.teammateRequests.map((req, i) => (
              <p
                key={i}
                className="inline-block rounded-lg bg-b2b-purple/10 px-3 py-1.5 text-sm font-semibold text-b2b-purple"
              >
                🔍 {formatTeammateRequest(req.quantity, req.gender, req.division)}
              </p>
            ))}
            {post.linkedEvent && (
              <p className="mt-1 text-xs text-b2b-ink/50">
                Posted from{" "}
                <Link href={`/events/${post.linkedEvent.id}/notices`} className="font-semibold text-b2b-pink hover:underline">
                  {post.linkedEvent.name}
                </Link>
              </p>
            )}
          </div>
        )}

        {editingPost && (
          <EditModal
            title="Edit post"
            initialValue={editPostText}
            saving={postSaving}
            error={postError}
            onSave={submitEditPost}
            onClose={() => setEditingPost(false)}
          />
        )}
        {!editingPost && (post.sharedBy || popped) && contentText && (
          <p className="whitespace-pre-wrap break-words text-b2b-ink">
            <MentionText text={contentText} />
          </p>
        )}

        {post.gifUrl && (
          <div className={`relative ${post.sharedBy || popped ? "mt-2" : "mt-3"}`} onClick={handleGifClick}>
            {/* eslint-disable-next-line @next/next/no-img-element -- external, unsized GIF from Tenor */}
            <img
              src={post.gifUrl}
              alt=""
              className={
                post.sharedBy || popped ? "max-h-72 w-full rounded object-cover" : "max-h-96 w-full object-cover"
              }
            />
            <DoubleTapHeart show={showGifHeart} />
          </div>
        )}

        {post.media.length > 0 ? (
          <PostMediaCarousel
            items={post.media}
            flush={!post.sharedBy && !popped}
            onDoubleTap={likeFromDoubleTap}
          />
        ) : (
          <>
            {post.photo && (
              <ExpandableImage
                src={post.photo}
                alt="Post photo"
                onDoubleTap={likeFromDoubleTap}
                // A share-card is baked at its own square aspect (see
                // Post.isShareCard, and FeedPostA/FeedPostC in
                // shareCards/templates.tsx) — a dedicated feed-shaped
                // template, not the tall Story/Instagram card cropped down,
                // so it gets its own square box instead of the generic
                // photo frame's landscape-ish max-height crop.
                className={
                  post.isShareCard
                    ? post.sharedBy || popped
                      ? "mt-2 block aspect-square w-full rounded object-cover"
                      : "mt-3 block aspect-square w-full object-cover"
                    : post.sharedBy || popped
                      ? "mt-2 max-h-72 w-full rounded object-cover"
                      : "mt-3 max-h-96 w-full object-cover"
                }
              />
            )}

            {post.video && (
              <AutoplayVideo
                src={post.video}
                poster={post.videoThumbnail}
                onDoubleTap={likeFromDoubleTap}
                // Width-driven, not height-driven: a vertical phone video
                // previously got capped by height first, leaving it narrow
                // with empty space either side in a wide feed card. Capping
                // width instead (to a phone-sized column, mx-auto to center
                // it in a wider card) and leaving height unconstrained lets
                // a portrait video fill that column at its real aspect
                // ratio, the same way Instagram/TikTok show one on desktop —
                // a max-height here would otherwise have to pick between
                // distorting the video or letterboxing it to hit the cap.
                className={
                  post.sharedBy || popped
                    ? "mx-auto mt-2 block w-full max-w-[420px] rounded"
                    : "mt-3 block w-full"
                }
              />
            )}
          </>
        )}
      </div>
      {!hasMedia && <DoubleTapHeart show={showBodyHeart} />}
      </div>

      <div
        className={`mt-3 flex items-center justify-between border-t border-b2b-purple/10 pt-3 text-sm ${popped ? "" : "px-3"}`}
      >
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleLike}
              disabled={likeBusy}
              aria-label={liked ? "Unlike" : "Like"}
              className={`flex items-center gap-1 font-medium disabled:opacity-50 ${liked ? "text-b2b-pink" : "text-b2b-ink/50 hover:text-b2b-pink"}`}
            >
              <LikeIcon className="h-5 w-5" filled={liked} />
            </button>
            {popped && likeCount > 0 && (
              <Link href={`/posts/${post.id}/likes`} className="font-medium text-b2b-ink/50 hover:underline">
                {likeCount}
              </Link>
            )}
          </span>
          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            aria-label="Comments"
            className="flex items-center gap-1 font-medium text-b2b-ink/50 hover:text-b2b-pink"
          >
            <CommentIcon className="h-5 w-5" />
            {comments.length > 0 && comments.length}
          </button>
          {(post.canShare || shared) && (
            <button
              type="button"
              onClick={shared ? unshareNow : () => setShareSheetOpen(true)}
              disabled={shareBusy}
              aria-label={shared ? "Unshare" : "Share"}
              className={`flex items-center gap-1 font-medium disabled:opacity-50 ${shared ? "text-b2b-pink" : "text-b2b-ink/50 hover:text-b2b-pink"}`}
            >
              <ShareIcon className="h-5 w-5" />
              {shareCount > 0 && shareCount}
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setPostReactionPickerOpen((v) => !v)}
              aria-label="React"
              className="flex items-center gap-1 font-medium text-b2b-ink/50 hover:text-b2b-pink"
            >
              <SmileyIcon className="h-5 w-5" />
            </button>
            {postReactionPickerOpen && (
              <EmojiPicker
                onSelect={(emoji) => {
                  togglePostReaction(emoji);
                  setPostReactionPickerOpen(false);
                }}
                onClose={() => setPostReactionPickerOpen(false)}
              />
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={toggleSave}
          disabled={saveBusy}
          aria-label={saved ? "Unsave" : "Save"}
          className={`disabled:opacity-50 ${saved ? "text-b2b-pink" : "text-b2b-ink/50 hover:text-b2b-pink"}`}
        >
          <SaveIcon className="h-5 w-5" filled={saved} />
        </button>
      </div>

      {!popped && likeCount > 0 && (
        <div className="mt-2 px-3">
          <Link href={`/posts/${post.id}/likes`} className="text-sm font-semibold text-b2b-ink hover:underline">
            {likeCount} {likeCount === 1 ? "like" : "likes"}
          </Link>
        </div>
      )}

      {postReactions.length > 0 && (
        <div className={`mt-3 ${popped ? "" : "px-3"}`}>
          <ReactionBar reactions={postReactions} onToggle={togglePostReaction} />
        </div>
      )}

      {showComments && (
        <div
          className={`mt-3 flex flex-col gap-3 border-t border-b2b-purple/10 pt-3 ${popped ? "" : "px-3 pb-3"}`}
        >
          {topLevelComments.map((c) => renderComment(c, 0))}
          <ComposerBar placeholder="Add a comment..." onClick={() => setCommentComposerOpen(true)} />
          <input
            ref={commentMediaInputRef}
            type="file"
            accept={MEDIA_ACCEPT}
            onChange={handleCommentMediaChange}
            className="hidden"
          />
          <ComposerModal
            open={commentComposerOpen}
            onClose={() => setCommentComposerOpen(false)}
            title="Add a comment"
            value={commentText}
            onChange={setCommentText}
            onSubmit={submitComment}
            submitting={commentBusy}
            placeholder="Add a comment..."
            error={commentMediaError}
            attachmentItems={[
              { key: "media", label: "📷 Photo / Video", onClick: () => commentMediaInputRef.current?.click() },
              { key: "gif", label: "GIF", onClick: () => setCommentGifPickerOpen(true) },
            ]}
            gifPicker={
              commentGifPickerOpen && (
                <GifPicker onSelect={sendCommentGif} onClose={() => setCommentGifPickerOpen(false)} />
              )
            }
          />
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        message="This will permanently remove the post, along with its comments and likes."
        onConfirm={confirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
        confirming={deleting}
      />
      <ConfirmDialog
        open={commentDeleteTargetId !== null}
        message="This will permanently remove the comment, along with any replies to it."
        onConfirm={confirmCommentDelete}
        onCancel={() => setCommentDeleteTargetId(null)}
        confirming={commentDeleting}
      />
      <ConfirmDialog
        open={confirmUnshareOpen}
        title="Remove this from your feed?"
        message="This only removes your share — the original post is unaffected."
        confirmLabel="Unshare"
        onConfirm={confirmUnshare}
        onCancel={() => setConfirmUnshareOpen(false)}
        confirming={unsharing}
      />

      {shareSheetOpen && (
        <ShareSheet
          target={{
            kind: "post",
            postId: post.id,
            onShareToFeed: openShareComposer,
            // Same Result-card family as an EVENT_RESULT post — an
            // "attending"/team-join post (linkedEvent, no workout of its
            // own) has no score either, see loadFeedStoryData.
            isResult: post.type === "EVENT_RESULT" || (!!post.linkedEvent && post.type !== "TEAMMATE_REQUEST"),
            // A video post has no rendered share-card template to offer
            // (loadFeedStoryData has no footage of its own to draw from) —
            // ShareSheet shares the real video file instead when this is
            // set, skipping the format-card step entirely.
            video: post.video
              ? { url: post.video, thumbnail: post.videoThumbnail }
              : (() => {
                  const videoItem = post.media.find((m) => m.kind === "VIDEO");
                  return videoItem ? { url: videoItem.url, thumbnail: videoItem.thumbnail } : null;
                })(),
          }}
          onClose={() => setShareSheetOpen(false)}
        />
      )}

      {composingShare && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          style={composingShareViewport ? { top: composingShareViewport.top, height: composingShareViewport.height } : undefined}
          onClick={() => setComposingShare(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-b2b-card p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-base font-semibold text-b2b-ink">Share this post</p>
            <MentionTextarea
              rows={3}
              value={shareMessageDraft}
              onChange={setShareMessageDraft}
              placeholder="Say something about this (optional)..."
              // text-base, not text-sm — autoFocus + a sub-16px input is
              // the trigger for iOS Safari's auto-zoom-on-focus, which can
              // get stuck past closing this modal (see ComposerModal).
              className="mt-3 w-full rounded border border-gray-300 px-2 py-1.5 text-base focus:border-b2b-pink focus:outline-none"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setComposingShare(false)}
                className="rounded px-3 py-1.5 text-sm font-medium text-b2b-ink/60 hover:bg-b2b-bg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitShare}
                disabled={shareBusy}
                className="rounded bg-b2b-pink px-3 py-1.5 text-sm font-medium text-white hover:bg-b2b-pink-dark disabled:opacity-50"
              >
                {shareBusy ? "Sharing..." : "Share"}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
      </div>
    </>
  );
}
