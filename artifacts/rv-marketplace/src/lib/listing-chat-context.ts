export type ListingChatContext = {
  id: string;
  title: string;
};

let currentListing: ListingChatContext | null = null;

export function setListingChatContext(listing: ListingChatContext | null): void {
  currentListing = listing;
}

export function getListingChatContext(): ListingChatContext | null {
  return currentListing;
}

/** API-only prefix so the floating Outfitter knows which RV is on screen. */
export function messagesWithListingContext<T extends { role: string; content: string }>(
  messages: T[],
  listing: ListingChatContext | null = getListingChatContext(),
): T[] {
  if (!listing?.id) return messages;
  const title = listing.title.trim() || listing.id;
  const note = `The shopper is viewing this RV listing: id ${listing.id}, title "${title}". Answer about this RV unless they ask about something else.`;
  const copy = messages.map((message) => ({ ...message }));
  for (let i = copy.length - 1; i >= 0; i--) {
    if (copy[i].role === "user") {
      copy[i] = { ...copy[i], content: `${note}\n\n${copy[i].content}` };
      break;
    }
  }
  return copy;
}
