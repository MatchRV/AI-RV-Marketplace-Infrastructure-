/** Only the fixed Tiffin/Newmar shopping experience can request the combined scope. */
export function luxuryMakeScope(rawMake: string): string[] | undefined {
  return rawMake === "Tiffin,Newmar" ? ["Tiffin", "Newmar"] : undefined;
}
