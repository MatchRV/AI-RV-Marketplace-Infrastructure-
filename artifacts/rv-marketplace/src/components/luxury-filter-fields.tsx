import { useSyncExternalStore, type ReactNode } from "react";
import {
  LUXURY_BRAND_CHOICES,
  LUXURY_BUDGET_OPTIONS,
  LUXURY_CONDITION_OPTIONS,
  formatLuxuryBrandLabel,
} from "@/lib/luxury-catalog-options";
import type { ShopCondition } from "@/lib/shop-state";

export type LuxuryFilterVariant = "hero" | "catalog";

const URL_EVENTS = ["popstate", "pushState", "replaceState", "hashchange"] as const;

function subscribeShopSearch(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  for (const evt of URL_EVENTS) window.addEventListener(evt, callback);
  return () => {
    for (const evt of URL_EVENTS) window.removeEventListener(evt, callback);
  };
}

function getClientSearch(): string {
  return typeof window === "undefined" ? "" : window.location.search;
}

function getServerSearch(): string {
  return "";
}

/** Shared SSR-safe subscription to window.location.search for hero and catalog filter sync. */
export function useShopUrlSearch(): string {
  return useSyncExternalStore(subscribeShopSearch, getClientSearch, getServerSearch);
}

const HERO_LABEL_CLASS = "block text-sm font-semibold text-[#E6E1D6]";
const CATALOG_LABEL_CLASS = "block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1";

function fieldLabelClass(variant: LuxuryFilterVariant): string {
  return variant === "hero" ? HERO_LABEL_CLASS : CATALOG_LABEL_CLASS;
}

function fieldSelectClass(variant: LuxuryFilterVariant, compact = false): string {
  if (variant === "hero") {
    return "mt-1.5 w-full bg-[#141413] text-[#F8F5ED] rounded-md border border-[#3B362C] px-3 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";
  }
  return `w-full rounded-xl bg-[#040B12] border border-white/15 px-3 ${compact ? "py-2" : "py-2.5"} text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]`;
}

export const LUXURY_FILTER_LABELS = {
  brand: "Brand or converter",
  brandDefault: "All verified luxury brands",
  series: "Series",
  seriesDefault: "All series",
  condition: "Condition",
  budget: "Budget",
  priceDisclosed: "Price disclosed only",
} as const;

export function LuxuryBrandSelect({
  id,
  value,
  onChange,
  variant,
  choices = LUXURY_BRAND_CHOICES,
  defaultValue = "",
  defaultLabel = LUXURY_FILTER_LABELS.brandDefault,
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  variant: LuxuryFilterVariant;
  choices?: readonly string[];
  defaultValue?: string;
  defaultLabel?: string;
  testId?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={fieldLabelClass(variant)}>
        {LUXURY_FILTER_LABELS.brand}
      </label>
      <select
        id={id}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={fieldSelectClass(variant)}
      >
        <option value={defaultValue}>{defaultLabel}</option>
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {formatLuxuryBrandLabel(choice)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function LuxurySeriesSelect({
  id,
  value,
  onChange,
  variant,
  options,
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  variant: LuxuryFilterVariant;
  options: readonly string[];
  testId?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={fieldLabelClass(variant)}>
        {LUXURY_FILTER_LABELS.series}
      </label>
      <select
        id={id}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={fieldSelectClass(variant)}
      >
        <option value="">{LUXURY_FILTER_LABELS.seriesDefault}</option>
        {options.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function LuxuryConditionSelect({
  id,
  value,
  onChange,
  variant,
  testId,
}: {
  id: string;
  value: ShopCondition;
  onChange: (value: ShopCondition) => void;
  variant: LuxuryFilterVariant;
  testId?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={fieldLabelClass(variant)}>
        {LUXURY_FILTER_LABELS.condition}
      </label>
      <select
        id={id}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value as ShopCondition)}
        className={fieldSelectClass(variant)}
      >
        {LUXURY_CONDITION_OPTIONS.map((opt) => (
          <option key={opt.value || "all"} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function LuxuryBudgetSelect({
  id,
  value,
  onChange,
  variant,
  compact = false,
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  variant: LuxuryFilterVariant;
  compact?: boolean;
  testId?: string;
}) {
  const hasPreset = !value || LUXURY_BUDGET_OPTIONS.some(([preset]) => preset === value);
  const customNum = !hasPreset ? Number(value) : NaN;
  const customLabel =
    Number.isFinite(customNum) && customNum >= 1000
      ? `Up to $${customNum.toLocaleString("en-US")}`
      : "";

  return (
    <div>
      <label htmlFor={id} className={fieldLabelClass(variant)}>
        {LUXURY_FILTER_LABELS.budget}
      </label>
      <select
        id={id}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={fieldSelectClass(variant, compact)}
      >
        {LUXURY_BUDGET_OPTIONS.map(([preset, label]) => (
          <option key={preset || "any"} value={preset}>
            {label}
          </option>
        ))}
        {!hasPreset && customLabel && <option value={value}>{customLabel}</option>}
      </select>
    </div>
  );
}

export function LuxuryPriceDisclosedToggle({
  checked,
  onToggle,
  variant,
  testId,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  variant: "checkbox" | "pill";
  testId?: string;
}) {
  if (variant === "checkbox") {
    return (
      <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#E6E1D6] cursor-pointer">
        <input
          type="checkbox"
          data-testid={testId}
          checked={checked}
          onChange={(e) => onToggle(e.target.checked)}
        />
        {LUXURY_FILTER_LABELS.priceDisclosed}
      </label>
    );
  }
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={checked}
      onClick={() => onToggle(!checked)}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
        checked
          ? "border-[#D9BD86] bg-[#D9BD86] text-[#141413]"
          : "border-white/15 bg-[#040B12] text-[#EAF2F5] hover:border-[#D9BD86]/60"
      }`}
    >
      {LUXURY_FILTER_LABELS.priceDisclosed}
    </button>
  );
}

/**
 * Single shared Luxury filter controls rendered by both LuxuryHeroFinder and ShopExplorer
 * so labels, option sets, and URL-backed values stay 100% unified.
 */
export function LuxuryFilterFields({
  variant,
  idPrefix,
  testIdPrefix,
  make,
  onMakeChange,
  brandChoices,
  brandDefaultValue = "",
  brandDefaultLabel = LUXURY_FILTER_LABELS.brandDefault,
  showBrand = true,
  series,
  onSeriesChange,
  seriesOptions,
  showSeries = false,
  condition,
  onConditionChange,
  priceMax,
  onPriceMaxChange,
  showBudget = false,
  slidesSlot,
}: {
  variant: LuxuryFilterVariant;
  idPrefix: string;
  testIdPrefix: "hero-filter" | "filter";
  make?: string;
  onMakeChange?: (value: string) => void;
  brandChoices?: readonly string[];
  brandDefaultValue?: string;
  brandDefaultLabel?: string;
  showBrand?: boolean;
  series?: string;
  onSeriesChange?: (value: string) => void;
  seriesOptions?: readonly string[];
  showSeries?: boolean;
  condition: ShopCondition;
  onConditionChange: (value: ShopCondition) => void;
  priceMax?: string;
  onPriceMaxChange?: (value: string) => void;
  showBudget?: boolean;
  slidesSlot?: ReactNode;
}) {
  return (
    <>
      {showBrand && onMakeChange && (
        <LuxuryBrandSelect
          id={`${idPrefix}-brand`}
          testId={`${testIdPrefix}-brand`}
          value={make ?? ""}
          onChange={onMakeChange}
          variant={variant}
          choices={brandChoices}
          defaultValue={brandDefaultValue}
          defaultLabel={brandDefaultLabel}
        />
      )}
      {slidesSlot}
      {showSeries && seriesOptions && onSeriesChange && (
        <LuxurySeriesSelect
          id={`${idPrefix}-series`}
          testId={`${testIdPrefix}-series`}
          value={series ?? ""}
          onChange={onSeriesChange}
          variant={variant}
          options={seriesOptions}
        />
      )}
      <LuxuryConditionSelect
        id={`${idPrefix}-condition`}
        testId={`${testIdPrefix}-condition`}
        value={condition}
        onChange={onConditionChange}
        variant={variant}
      />
      {showBudget && onPriceMaxChange && (
        <LuxuryBudgetSelect
          id={`${idPrefix}-budget`}
          testId={`${testIdPrefix}-budget`}
          value={priceMax ?? ""}
          onChange={onPriceMaxChange}
          variant={variant}
        />
      )}
    </>
  );
}
