import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { isFloorplanUrl } from "@workspace/agent-core";
import * as Dialog from "@radix-ui/react-dialog";

export function ListingGallery({ photos, title, index, select }: {
  photos: string[]; title: string; index: number; select: (index: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const start = useRef<{x: number; y: number} | null>(null);
  const swiped = useRef(false);
  const advance = (delta: number) => select((index + photos.length + delta) % photos.length);
  const src = photos[index];
  const floorplan = isFloorplanUrl(src);
  useEffect(() => {
    if (photos.length < 2) return;
    const next = new Image();
    next.src = photos[(index + 1) % photos.length];
  }, [src, index, photos.length]);

  function surface(full: boolean) {
    return (
      <div role="group" aria-label="RV photos"
        className={full ? "relative h-full w-full" : "relative aspect-[16/10] overflow-hidden rounded-2xl bg-[#101b24]"}
        style={{ touchAction: "pan-y pinch-zoom" }}
        onKeyDown={e => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            advance(e.key === "ArrowRight" ? 1 : -1);
          }
        }}
        onTouchStart={e => {
          swiped.current = false;
          start.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
        }}
        onTouchCancel={() => { start.current = null; }}
        onTouchEnd={e => {
          const first = start.current;
          start.current = null;
          if (!first || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - first.x;
          const dy = e.changedTouches[0].clientY - first.y;
          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            swiped.current = true;
            advance(dx < 0 ? 1 : -1);
          }
        }}
        onClickCapture={e => {
          if (swiped.current && e.detail !== 0) { e.preventDefault(); e.stopPropagation(); }
          swiped.current = false;
        }}
      >
        <img key={src} src={src} alt={title + ", photo " + (index + 1) + " of " + photos.length}
          width={1280} height={800} draggable={false} fetchPriority="high" decoding="async"
          className={"h-full w-full " + (full || floorplan ? "object-contain" : "object-cover")} />
        {!full && <Dialog.Trigger aria-label="View photos full screen" className="absolute inset-0 flex items-start justify-end p-3">
          <span className="flex items-center gap-1 rounded-full bg-black/75 px-3 py-2 text-xs font-bold text-white"><Maximize2 size={16} /> Full screen</span>
        </Dialog.Trigger>}
        {photos.length > 1 && ([-1, 1] as const).map(dir => (
          <button key={dir} type="button" aria-label={dir < 0 ? "Previous photo" : "Next photo"}
            className={"absolute top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-slate-900 shadow-lg " + (dir < 0 ? "left-2" : "right-2")}
            onClick={() => advance(dir)}>{dir < 0 ? <ChevronLeft /> : <ChevronRight />}</button>
        ))}
        <span aria-live="polite" className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/75 px-3 py-1 text-sm font-bold text-white">
          {floorplan && "Floor plan · "}{index + 1} / {photos.length}
        </span>
      </div>
    );
  }

  return (
    <Dialog.Root open={expanded} onOpenChange={setExpanded}>
      {surface(false)}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black" />
        <Dialog.Content className="fixed inset-0 z-[81] bg-black text-white" aria-describedby={undefined}
          onKeyDown={e => {
            if (e.defaultPrevented) return;
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") advance(e.key === "ArrowRight" ? 1 : -1);
          }}>
          <Dialog.Title className="sr-only">{title} photos</Dialog.Title>
          {surface(true)}
          <Dialog.Close className="absolute right-3 top-[max(12px,env(safe-area-inset-top))] min-h-11 rounded-full bg-black/80 px-5 font-bold text-white">Close</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
