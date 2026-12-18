// Clip constants and the card shape, kept apart from src/lib/clips.ts (which
// talks to the database) so client components can import them.
import type { FollowStatus } from "@/components/FollowButton";

/** Longest caption a clip can carry — about Instagram's own first-line-and-a-bit, not an essay. */
export const MAX_CLIP_CAPTION_LENGTH = 300;

/** How many clips the Clips tab loads at a time (it fetches the next batch as you near the end). */
export const CLIPS_PAGE_SIZE = 8;

export type ClipCardData = {
  id: string;
  photo: string | null;
  video: string | null;
  videoThumbnail: string | null;
  videoOverlay: string | null;
  caption: string | null;
  createdAt: string;
  author: { id: string; name: string; photo: string | null };
  mentions: { id: string; name: string }[];
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  isMine: boolean;
  /** The viewer's relationship to the author — drives the Follow button on the clip itself. */
  followStatus: FollowStatus;
};

