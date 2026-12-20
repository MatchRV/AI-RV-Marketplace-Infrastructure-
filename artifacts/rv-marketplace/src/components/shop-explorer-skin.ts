export type ExplorerTone = "night" | "forest";

export interface ExplorerSkin {
  section: string;
  kicker: string;
  heading: string;
  sub: string;
  tablist: string;
  tabOn: string;
  tabOff: string;
  form: string;
  label: string;
  field: string;
  apply: string;
  more: string;
  clear: string;
  count: string;
  error: string;
  empty: string;
  emptyTitle: string;
  emptyBody: string;
  skeleton: string;
  card: string;
  photoBg: string;
  badge: string;
  cardTitle: string;
  price: string;
  fact: string;
  place: string;
  pin: string;
  cardFoot: string;
  quick: string;
  full: string;
  pager: string;
  pagerBtn: string;
  pagerNext: string;
  pageMeta: string;
  swipeLoad: string;
  swipeMeta: string;
  heart: string;
  complete: string;
  completeTitle: string;
  likeRow: string;
  likeTitle: string;
  ghostBtn: string;
}

const NIGHT: ExplorerSkin = {
  section: "bg-[#040B12] text-[#EAF2F5] px-4 py-12 border-b border-white/10",
  kicker: "font-app-mono text-[#2DE2D2] text-xs font-bold uppercase tracking-widest mb-2",
  heading: "font-app-display font-extrabold text-3xl text-[#EAF2F5]",
  sub: "text-sm text-[#A3B5C1] mt-1",
  tablist: "inline-flex self-start md:self-auto rounded-2xl bg-[#07131D] border border-white/15 p-1 gap-1",
  tabOn: "bg-[#2DE2D2] text-[#040B12]",
  tabOff: "text-[#A3B5C1] hover:text-[#EAF2F5]",
  form: "rounded-2xl bg-[#07131D] border border-white/10 p-4 mb-6 space-y-3",
  label: "block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1",
  field: "w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]",
  apply: "shrink-0 rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-3.5 py-2.5 text-sm inline-flex items-center gap-1 hover:brightness-110 transition-all",
  more: "inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#040B12] px-3 py-1.5 text-xs font-bold text-[#EAF2F5] hover:border-[#2DE2D2]/60",
  clear: "inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold text-[#A3B5C1] hover:text-[#EAF2F5]",
  count: "font-app-mono text-xs text-[#8FF5EA]",
  error: "rounded-2xl bg-rose-950/50 border border-rose-500/40 p-4 text-sm text-rose-200 mb-6",
  empty: "rounded-2xl bg-[#07131D] border border-white/10 p-10 text-center",
  emptyTitle: "font-app-display font-bold text-xl text-[#EAF2F5]",
  emptyBody: "text-sm text-[#A3B5C1] mt-2",
  skeleton: "rounded-2xl bg-[#07131D] border border-white/10 overflow-hidden animate-pulse",
  card: "rounded-2xl bg-[#07131D] border border-white/10 overflow-hidden flex flex-col hover:border-[#2DE2D2]/50 transition-colors",
  photoBg: "relative w-full bg-[#0A1A27]",
  badge: "absolute top-3 left-3 rounded-full bg-[#040B12]/80 border border-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#EAF2F5]",
  cardTitle: "font-app-display font-bold text-base text-[#EAF2F5] leading-snug line-clamp-2",
  price: "font-app-mono font-extrabold text-xl text-[#2DE2D2] mt-1.5",
  fact: "rounded-full bg-[#0A1A27] border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#CBD5E1]",
  place: "mt-auto pt-3 flex items-center gap-1.5 text-xs text-[#A3B5C1]",
  pin: "w-3.5 h-3.5 text-[#2DE2D2] shrink-0",
  cardFoot: "px-4 py-2.5 border-t border-white/10 flex items-center justify-between gap-2 bg-[#061019]",
  quick: "text-xs font-bold text-[#2DE2D2] hover:text-[#8FF5EA]",
  full: "inline-flex items-center gap-1 text-xs font-semibold text-[#A3B5C1] hover:text-[#EAF2F5]",
  pager: "mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#07131D] border border-white/10 px-4 py-3",
  pagerBtn: "inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-[#EAF2F5] disabled:opacity-40 hover:border-[#2DE2D2]",
  pagerNext: "inline-flex items-center gap-1.5 rounded-xl bg-[#2DE2D2] text-[#040B12] px-4 py-2 text-sm font-bold disabled:opacity-40 hover:brightness-110",
  pageMeta: "font-app-mono text-xs text-[#A3B5C1]",
  swipeLoad: "rounded-3xl bg-[#07131D] border border-white/10 p-10 text-center",
  swipeMeta: "flex items-center justify-between text-xs font-app-mono text-[#8FF5EA] mb-3 px-1",
  heart: "w-3.5 h-3.5 text-[#2DE2D2]",
  complete: "rounded-3xl bg-[#07131D] border border-white/15 p-6 text-left",
  completeTitle: "font-app-display font-extrabold text-2xl text-[#EAF2F5] flex items-center gap-2",
  likeRow: "w-full flex gap-3 text-left rounded-2xl bg-[#0A1A27] border border-white/10 p-2.5 hover:border-[#2DE2D2]/60",
  likeTitle: "font-bold text-sm text-[#EAF2F5] truncate",
  ghostBtn: "rounded-xl border border-white/15 bg-[#040B12] py-2.5 text-xs font-bold text-[#EAF2F5] hover:border-[#2DE2D2]",
};

const FOREST: ExplorerSkin = {
  section: "bg-[#F3EEE4] text-[#1C2B22] px-4 py-10 border-b border-[#D7CBB8]",
  kicker: "font-app-mono text-[#3F5C45] text-xs font-bold uppercase tracking-widest mb-2",
  heading: "font-app-display font-extrabold text-3xl text-[#1C2B22]",
  sub: "text-sm text-[#5C6B60] mt-1",
  tablist: "inline-flex self-start md:self-auto rounded-2xl bg-[#E7EFE4] border border-[#C5D1C0] p-1 gap-1",
  tabOn: "bg-[#2F4A38] text-[#F6F1E7]",
  tabOff: "text-[#5C6B60] hover:text-[#1C2B22]",
  form: "rounded-2xl bg-[#FBF7F0] border border-[#D7CBB8] p-4 mb-6 space-y-3 shadow-[0_10px_30px_rgba(47,74,56,0.06)]",
  label: "block text-[11px] font-bold uppercase tracking-wider text-[#5C6B60] mb-1",
  field: "w-full rounded-xl bg-white border border-[#D7CBB8] px-3 py-2.5 text-sm text-[#1C2B22] outline-none focus:border-[#3F5C45]",
  apply: "shrink-0 rounded-xl bg-[#2F4A38] text-[#F6F1E7] font-bold px-3.5 py-2.5 text-sm inline-flex items-center gap-1 hover:bg-[#3F5C45] transition-all",
  more: "inline-flex items-center gap-1.5 rounded-xl border border-[#C5D1C0] bg-white px-3 py-1.5 text-xs font-bold text-[#1C2B22] hover:border-[#3F5C45]",
  clear: "inline-flex items-center gap-1 rounded-xl border border-[#C5D1C0] px-3 py-1.5 text-xs font-bold text-[#5C6B60] hover:text-[#1C2B22]",
  count: "font-app-mono text-xs text-[#3F5C45]",
  error: "rounded-2xl bg-[#F8E8E4] border border-[#C47A62] p-4 text-sm text-[#7A3324] mb-6",
  empty: "rounded-2xl bg-[#FBF7F0] border border-[#D7CBB8] p-10 text-center",
  emptyTitle: "font-app-display font-bold text-xl text-[#1C2B22]",
  emptyBody: "text-sm text-[#5C6B60] mt-2",
  skeleton: "rounded-2xl bg-[#FBF7F0] border border-[#D7CBB8] overflow-hidden animate-pulse",
  card: "rounded-2xl bg-[#FBF7F0] border border-[#D7CBB8] overflow-hidden flex flex-col hover:border-[#3F5C45]/50 transition-colors shadow-[0_8px_24px_rgba(47,74,56,0.06)]",
  photoBg: "relative w-full bg-[#E7EFE4]",
  badge: "absolute top-3 left-3 rounded-full bg-[#1C2B22]/80 border border-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#F6F1E7]",
  cardTitle: "font-app-display font-bold text-base text-[#1C2B22] leading-snug line-clamp-2",
  price: "font-app-mono font-extrabold text-xl text-[#8B5A3C] mt-1.5",
  fact: "rounded-full bg-[#E7EFE4] border border-[#C5D1C0] px-2.5 py-0.5 text-[11px] font-semibold text-[#2F4A38]",
  place: "mt-auto pt-3 flex items-center gap-1.5 text-xs text-[#5C6B60]",
  pin: "w-3.5 h-3.5 text-[#3F5C45] shrink-0",
  cardFoot: "px-4 py-2.5 border-t border-[#D7CBB8] flex items-center justify-between gap-2 bg-[#F3EEE4]",
  quick: "text-xs font-bold text-[#2F4A38] hover:text-[#8B5A3C]",
  full: "inline-flex items-center gap-1 text-xs font-semibold text-[#5C6B60] hover:text-[#1C2B22]",
  pager: "mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FBF7F0] border border-[#D7CBB8] px-4 py-3",
  pagerBtn: "inline-flex items-center gap-1.5 rounded-xl border border-[#C5D1C0] px-4 py-2 text-sm font-bold text-[#1C2B22] disabled:opacity-40 hover:border-[#3F5C45]",
  pagerNext: "inline-flex items-center gap-1.5 rounded-xl bg-[#2F4A38] text-[#F6F1E7] px-4 py-2 text-sm font-bold disabled:opacity-40 hover:bg-[#3F5C45]",
  pageMeta: "font-app-mono text-xs text-[#5C6B60]",
  swipeLoad: "rounded-3xl bg-[#FBF7F0] border border-[#D7CBB8] p-10 text-center",
  swipeMeta: "flex items-center justify-between text-xs font-app-mono text-[#3F5C45] mb-3 px-1",
  heart: "w-3.5 h-3.5 text-[#8B5A3C]",
  complete: "rounded-3xl bg-[#FBF7F0] border border-[#D7CBB8] p-6 text-left",
  completeTitle: "font-app-display font-extrabold text-2xl text-[#1C2B22] flex items-center gap-2",
  likeRow: "w-full flex gap-3 text-left rounded-2xl bg-white border border-[#D7CBB8] p-2.5 hover:border-[#3F5C45]/60",
  likeTitle: "font-bold text-sm text-[#1C2B22] truncate",
  ghostBtn: "rounded-xl border border-[#C5D1C0] bg-white py-2.5 text-xs font-bold text-[#1C2B22] hover:border-[#3F5C45]",
};

export function explorerSkin(tone: ExplorerTone = "night"): ExplorerSkin {
  return tone === "forest" ? FOREST : NIGHT;
}
