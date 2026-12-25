/** Scroll a chat pane to its latest message without moving the window. */
export function scrollChatContainerToEnd(container: { scrollTop: number; scrollHeight: number } | null | undefined): void {
  if (!container) return;
  container.scrollTop = container.scrollHeight;
}

/** The greeting and suggestion chips stay in view until the shopper actually chats. */
export function shouldAutoScrollChat(hasCompletedInitialMount: boolean): boolean {
  return hasCompletedInitialMount;
}
