/** Historical records can mirror an inquiry. Never infer permission to forward. */
export function reviewBucket(lead: {
  kind: string; source?: string | null; email?: string | null; phone?: string | null;
  name?: string | null; message?: string | null;
}) {
  if (lead.kind !== "buyer_lead") return "Other form";
  if (lead.source === "saved_listing" || !(lead.email?.trim() || lead.phone?.trim())) return "No outreach";
  if (/\btest\b/i.test(lead.name ?? "") || /@example\.(com|org|net)$/i.test(lead.email ?? "")) return "Possible test";
  if (lead.source !== "contact_dealer" || !lead.message?.trim()) return "Review intent";
  return "Check for existing inquiry";
}
