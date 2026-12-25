import { afterEach, describe, expect, it } from "vitest";
import { messagesWithListingContext, setListingChatContext } from "../src/lib/listing-chat-context";

afterEach(() => setListingChatContext(null));

describe("floating Outfitter listing context", () => {
  it("adds the listing id and title to the latest user message sent to the API", () => {
    setListingChatContext({ id: "stk:demo:1", title: "2024 Tiffin Allegro" });
    const outbound = messagesWithListingContext([
      { role: "assistant", content: "Hey there!" },
      { role: "user", content: "Does this have a bunk?" },
    ]);
    expect(outbound[1].content).toContain("stk:demo:1");
    expect(outbound[1].content).toContain("2024 Tiffin Allegro");
    expect(outbound[1].content).toContain("Does this have a bunk?");
    expect(outbound[0].content).toBe("Hey there!");
  });

  it("leaves messages unchanged when no listing is on screen", () => {
    const messages = [{ role: "user", content: "Help me find my perfect RV" }];
    expect(messagesWithListingContext(messages)).toEqual(messages);
  });
});
