import Link from "next/link";
import type { ProfileClipThumb } from "@/lib/clips";

/**
 * An athlete's clips as a 3-across grid of 9:16 tiles, like Reels on an
 * Instagram profile. A tile opens the Clips player on that clip, carrying on
 * through the same athlete's older clips.
 */
export function ProfileClipsGrid({
  userId,
  clips,
  total,
  isMe,
}: {
  userId: string;
  clips: ProfileClipThumb[];
  total: number;
  isMe: boolean;
}) {
  if (clips.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-b2b-ink/40">No clips yet.</p>
        {isMe && (
          <Link href="/clips" className="text-sm text-b2b-pink underline">
            Post your first clip
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-1">
        {clips.map((clip) => (
          <Link
            key={clip.id}
            href={`/clips?clip=${clip.id}&user=${userId}`}
            className="relative aspect-[9/16] overflow-hidden rounded-md bg-b2b-ink"
          >
            {clip.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element -- served upload path
              <img src={clip.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : clip.video ? (
              <video src={`${clip.video}#t=0.1`} preload="metadata" muted playsInline className="h-full w-full object-cover" />
            ) : null}
            <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4 text-xs font-semibold text-white">
              {clip.video ? (
                <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              ) : null}
              <span aria-label={`${clip.likeCount} likes`}>♥ {clip.likeCount}</span>
            </div>
          </Link>
        ))}
      </div>
      {total > clips.length && (
        <Link href={`/clips?user=${userId}`} className="text-center text-sm text-b2b-pink underline">
          Watch all clips ({total})
        </Link>
      )}
    </div>
  );
}
