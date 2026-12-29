import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { TEAL } from "./tokens";

const KEY = "matchrv_swipe_hint_seen";

/** Skippable cue on the real deck. Not a video. Honors reduced motion. */
function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

export function OnboardingHint({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [reduce, setReduce] = useState(prefersReducedMotion);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const onChange = () => setReduce(mq.matches);
    setReduce(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  if (!open) return null;
  const motion = reduce ? "" : "animate-bounce";
  return (
    <div role="status" aria-labelledby="swipe-hint-title" className="mb-3 rounded-3xl p-3" style={{ background: "rgba(11,31,58,.92)", border: "1px solid rgba(45,226,210,.35)" }}>
      <div className="flex items-start justify-between gap-3">
        <p id="swipe-hint-title" className="text-white font-extrabold text-base">How swiping works</p>
        <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-full px-4 text-sm font-extrabold" style={{ background: TEAL, color: "#0B1F3A" }}>Skip</button>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-white font-bold text-sm">
          <ArrowLeft size={22} className={motion} color="#fff" />Swipe left to pass
        </span>
        <span className="flex items-center gap-2 font-bold text-sm" style={{ color: TEAL }}>
          <ArrowRight size={22} className={motion} color={TEAL} /><span className="text-white">Swipe right to like</span>
        </span>
      </div>
      <p className="mt-2 text-white text-sm">The first card stays visible. Compare your likes and Change filters stay at the top.</p>
    </div>
  );
}

export function hintAlreadySeen(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
export function markHintSeen(): void {
  try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ }
}
