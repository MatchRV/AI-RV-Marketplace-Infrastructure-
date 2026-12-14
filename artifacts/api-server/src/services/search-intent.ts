/** Browsing is not a fit certification or an interview waiver. */
export function canBrowseNow(profile: {
  rvTypes?: readonly string[] | null;
  makes?: readonly string[] | null;
  models?: readonly string[] | null;
  place?: string | null;
  budgetMaxUsd?: number | null;
  budgetMinUsd?: number | null;
}) {
  const specific = Boolean(profile.rvTypes?.length || profile.makes?.length || profile.models?.length);
  const price = [profile.budgetMinUsd, profile.budgetMaxUsd].some(n => n != null && Number.isFinite(n) && n > 0);
  return specific && Boolean(profile.place?.trim() || price || (profile.makes?.length && profile.models?.length));
}
