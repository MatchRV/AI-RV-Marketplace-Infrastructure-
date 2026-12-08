import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiPathAllowedWithoutDatabase } from "../src/app";
import { createAskAiRouter } from "../src/routes/ask-ai";

async function startServer(fetchImpl?: typeof fetch) {
  const app = express();
  app.use(express.json());
  app.use("/api", createAskAiRouter({ fetchImpl }));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("POST /api/agent/parse-query", () => {
  const origKey = process.env.GEMINI_API_KEY;
  afterEach(() => {
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  });

  it("is allowed without a database", () => {
    expect(apiPathAllowedWithoutDatabase("POST", "/agent/parse-query")).toBe(true);
  });

  it("rejects empty or oversized prompts with 400", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const srv = await startServer();
    try {
      const r1 = await fetch(`${srv.url}/api/agent/parse-query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "   " }),
      });
      expect(r1.status).toBe(400);

      const r2 = await fetch(`${srv.url}/api/agent/parse-query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "a".repeat(1001) }),
      });
      expect(r2.status).toBe(400);
    } finally {
      await srv.close();
    }
  });

  it("returns 503 when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const srv = await startServer();
    try {
      const r = await fetch(`${srv.url}/api/agent/parse-query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Class C under $60k" }),
      });
      expect(r.status).toBe(503);
      const body = (await r.json()) as { error: string };
      expect(body.error).toBe("gemini_unavailable");
    } finally {
      await srv.close();
    }
  });

  it("returns structured parsed query from Gemini on 200", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      agentSummary: "Looking for Class C motorhomes under $60,000 near 80202.",
                      outfitterTip: "Check roof seals and generator hours on used Class C units.",
                      rvTypes: ["class_c"],
                      priceMaxUsd: 60000,
                      location: "80202",
                      radiusMiles: 200,
                      condition: "any",
                      desiredFeatures: [],
                      keywords: "slide-out",
                      sort: "best_match",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const srv = await startServer(mockFetch);
    try {
      const r = await fetch(`${srv.url}/api/agent/parse-query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Class C under $60k within 200 miles of 80202 with a slide-out" }),
      });
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const body = (await r.json()) as { parsed: { rvTypes: string[]; priceMaxUsd: number; keywords: string }; model: string };
      expect(body.parsed.rvTypes).toEqual(["class_c"]);
      expect(body.parsed.priceMaxUsd).toBe(60000);
      expect(body.parsed.keywords).toBe("slide-out");
      expect(body.model).toBeTruthy();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      await srv.close();
    }
  });

  it("returns 502 when Gemini upstream errors", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const mockFetch = vi.fn(async () => new Response("upstream error", { status: 500 })) as unknown as typeof fetch;
    const srv = await startServer(mockFetch);
    try {
      const r = await fetch(`${srv.url}/api/agent/parse-query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "Class B van" }),
      });
      expect(r.status).toBe(502);
      const body = (await r.json()) as { error: string };
      expect(body.error).toBe("ask_ai_failed");
    } finally {
      await srv.close();
    }
  });
});
