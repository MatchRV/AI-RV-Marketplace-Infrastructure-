import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BasicMarkdown } from "../src/lib/basic-markdown";

describe("Ask AI markdown", () => {
  it("renders bold and lists without leaving raw asterisks or HTML", () => {
    const html = renderToStaticMarkup(
      <BasicMarkdown text={"**Tacoma** can tow a light trailer.\n\n- Check the door-jamb sticker\n- Leave a margin\n\n<script>alert(1)</script>"} />,
    );
    expect(html).toContain("<strong>Tacoma</strong>");
    expect(html).toContain("<li>");
    expect(html).not.toContain("**Tacoma**");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });
});
