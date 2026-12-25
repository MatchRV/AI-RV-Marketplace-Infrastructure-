import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { scrollChatContainerToEnd, shouldAutoScrollChat } from "../src/lib/chat-scroll";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("outfitter chat stays inside its own pane", () => {
  it("does not auto-scroll on the initial mount, then follows later messages", () => {
    expect(shouldAutoScrollChat(false)).toBe(false);
    expect(shouldAutoScrollChat(true)).toBe(true);
  });

  it("sets scrollTop on the chat container and never asks the window to move", () => {
    const container = { scrollTop: 0, scrollHeight: 840 };
    scrollChatContainerToEnd(container);
    expect(container.scrollTop).toBe(840);
    scrollChatContainerToEnd(null);
  });

  it("the shared chat hook scrolls the message container, skips the first mount, and never calls scrollIntoView", () => {
    const hook = read("../src/hooks/use-chat-session.ts");
    const page = read("../src/pages/outfitter.tsx");
    const fab = read("../src/components/layout.tsx");
    expect(hook).toContain("scrollChatContainerToEnd");
    expect(hook).toContain("shouldAutoScrollChat");
    expect(hook).not.toContain("scrollIntoView");
    expect(page).toContain("messagesContainerRef");
    expect(page).not.toContain("scrollIntoView");
    expect(fab).toContain("messagesContainerRef");
  });
});
