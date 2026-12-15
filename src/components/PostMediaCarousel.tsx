"use client";

import { useRef, useState } from "react";
import { ExpandableImage } from "@/components/ExpandableImage";
import { AutoplayVideo } from "@/components/AutoplayVideo";
import type { PostMediaItem } from "@/components/PostCard";

// `heightClassName` only ever applies to the photo branch — a video sizes
// its own height (see MediaItem) since the photo's cap would otherwise
// recreate the narrow-with-empty-space problem a width-driven video avoids.
function MediaItem({
  item,
  roundedClassName,
  heightClassName,
  onDoubleTap,
}: {
  item: PostMediaItem;
  roundedClassName: string;
  heightClassName: string;
  onDoubleTap?: () => void;
}) {
  return item.kind === "VIDEO" ? (
    <AutoplayVideo src={item.url} poster={item.thumbnail} className={roundedClassName} onDoubleTap={onDoubleTap} />
  ) : (
    <ExpandableImage
      src={item.url}
      alt="Post photo"
      className={`w-full object-cover ${heightClassName} ${roundedClassName}`}
      onDoubleTap={onDoubleTap}
    />
  );
}

/** A post's photo(s)/video(s) — a single item renders plainly, more than one becomes a swipeable carousel with dot indicators. */
export function PostMediaCarousel({
  items,
  flush = false,
  onDoubleTap,
}: {
  items: PostMediaItem[];
  flush?: boolean;
  onDoubleTap?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  if (items.length === 0) return null;

  const roundedClassName = flush ? "" : "rounded";

  if (items.length === 1) {
    return (
      <MediaItem
        item={items[0]}
        roundedClassName={flush ? "" : "mt-3 rounded"}
        heightClassName="max-h-96"
        onDoubleTap={onDoubleTap}
      />
    );
  }

  function handleScroll() {
    const el = containerRef.current;
    if (!el || el.clientWidth === 0) return;
    setActiveIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  return (
    <div className={flush ? "" : "mt-3"}>
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className={`flex snap-x snap-mandatory overflow-x-auto ${roundedClassName}`}
      >
        {items.map((item) => (
          <div key={item.id} className="w-full shrink-0 snap-center">
            <MediaItem item={item} roundedClassName="" heightClassName="max-h-96" onDoubleTap={onDoubleTap} />
          </div>
        ))}
      </div>
      <div className={`flex justify-center gap-1.5 ${flush ? "py-2" : "mt-2"}`}>
        {items.map((item, i) => (
          <span
            key={item.id}
            className={`h-1.5 w-1.5 rounded-full ${i === activeIndex ? "bg-b2b-pink" : "bg-b2b-purple/20"}`}
          />
        ))}
      </div>
    </div>
  );
}
