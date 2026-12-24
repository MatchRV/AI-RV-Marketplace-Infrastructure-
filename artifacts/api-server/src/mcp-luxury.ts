/**
 * Dedicated MatchRV Luxury MCP server mounted at `/mcp/luxury`.
 *
 * Strictly isolated from `/mcp` and `/mcp/v1` (which keep their frozen 11-tool
 * general marketplace contract intact). Every tool here queries the centralized
 * Luxury eligibility & deduplication pool (`getLuxuryCatalogPool`).
 */
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { z } from "zod/v4";
import { LUXURY_MAX_PRICE_USD } from "./lib/luxury-eligibility";
import { getLuxuryCatalogPool, queryEligibleCatalog, unitDetail } from "./services/swipe-deck";
import { runLuxuryConcierge } from "./services/luxury-concierge-agent";

function mcpSchema<T extends z.ZodType>(schema: T) {
  const standard: T["~standard"] = schema["~standard"];
  return {
    "~standard": {
      ...standard,
      jsonSchema: {
        input: () => z.toJSONSchema(schema, { io: "input" }),
        output: () => z.toJSONSchema(schema, { io: "output" }),
      },
    },
  };
}

function jsonResult(data: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

const searchSchema = z.object({
  make: z
    .string()
    .max(60)
    .optional()
    .describe(
      "Manufacturer or Prevost conversion builder, e.g. Newmar, Tiffin, Foretravel, Entegra Coach, American Coach, Newell Coach, Marathon Coach, Liberty Coach, LOKI Coach.",
    ),
  model: z.string().max(60).optional().describe("Flagship series or model family, e.g. King Aire, Zephyr, Cornerstone, REALM, American Eagle, P50."),
  price_min_usd: z.number().int().min(25_000).max(LUXURY_MAX_PRICE_USD).optional(),
  price_max_usd: z.number().int().min(25_000).max(LUXURY_MAX_PRICE_USD).optional(),
  year_min: z.number().int().min(1980).max(2035).optional(),
  year_max: z.number().int().min(1980).max(2035).optional(),
  slides: z.number().int().min(1).max(6).optional(),
  condition: z.enum(["new", "used"]).optional(),
  q: z.string().max(120).optional(),
  sort: z.enum(["best_match", "price_asc", "price_desc", "newest", "length_asc", "length_desc"]).optional(),
  limit: z.number().int().min(1).max(24).optional(),
  offset: z.number().int().min(0).max(100_000).optional(),
});

const getCoachSchema = z.object({
  unit_id: z.string().min(1).max(160),
});

const compareSchema = z.object({
  unit_ids: z.array(z.string().min(1).max(160)).min(2).max(4),
});

const guideSchema = z.object({
  query: z.string().min(1).max(500),
  make: z.string().max(60).optional(),
  model: z.string().max(60).optional(),
  budget_max_usd: z.number().int().min(25_000).max(LUXURY_MAX_PRICE_USD).optional(),
  slides: z.number().int().min(1).max(6).optional(),
});

function createLuxuryMcpServer() {
  const server = new McpServer({
    name: "matchrv-luxury-concierge",
    version: "1.0.0",
  });

  server.registerTool(
    "search_luxury_coaches",
    {
      title: "Search Luxury Motorcoaches",
      description:
        "Search verified MatchRV Luxury inventory: approved Class A diesel pushers and completed luxury bus conversions (including Prevost conversions) with usable exterior photography. Excludes Class B, B+, Class C, Super C, gas motorhomes, towables, bare chassis, commercial buses, sold/stale units, and photoless listings.",
      inputSchema: mcpSchema(searchSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const result = queryEligibleCatalog({
        luxuryOnly: true,
        makes: args.make ? [args.make] : undefined,
        models: args.model ? [args.model] : undefined,
        priceMinUsd: args.price_min_usd,
        priceMaxUsd: args.price_max_usd,
        yearMin: args.year_min,
        yearMax: args.year_max,
        slides: args.slides,
        condition: args.condition,
        search: args.q,
        sort: args.sort ?? "best_match",
        limit: args.limit ?? 12,
        offset: args.offset ?? 0,
      });
      return jsonResult({
        ...result,
        policy: "strict_luxury_class_a_diesel_and_verified_conversions_only",
        disclaimer: "Independent marketplace. Confirm price, equipment, conversion year, and availability with the seller.",
      });
    },
  );

  server.registerTool(
    "get_luxury_coach",
    {
      title: "Get Luxury Motorcoach Details",
      description: "Fetch verified details for one eligible MatchRV Luxury coach by ID. Excluded, sold, stale, or non-Luxury IDs return unit_not_found.",
      inputSchema: mcpSchema(getCoachSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ unit_id }) => {
      const detail = unitDetail(unit_id, undefined, { luxuryOnly: true });
      if (!detail) {
        return jsonResult(
          { error: "unit_not_found", guidance: "Only eligible Luxury coaches are accessible via MatchRV Luxury." },
          true,
        );
      }
      return jsonResult(detail);
    },
  );

  server.registerTool(
    "compare_luxury_coaches",
    {
      title: "Compare Luxury Motorcoaches",
      description: "Compare 2 to 4 eligible Luxury coaches side by side using verified catalog facts only.",
      inputSchema: mcpSchema(compareSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ unit_ids }) => {
      const pool = getLuxuryCatalogPool();
      const found = unit_ids.map((id) => pool.byId.get(id)).filter((e): e is NonNullable<typeof e> => Boolean(e));
      if (found.length < 2) {
        return jsonResult({ error: "insufficient_eligible_units", guidance: "Provide 2 to 4 eligible Luxury unit IDs." }, true);
      }
      return jsonResult({
        compared: found.map(({ unit, decision }) => ({
          id: unit.id,
          year: unit.year,
          make: decision.displayMake ?? unit.make,
          model: decision.displayModel ?? unit.model,
          conversionBuilder: decision.conversionBuilder,
          chassisPlatform: decision.chassisPlatform,
          tier: decision.tier,
          priceUsd: decision.isPriceOnRequest ? null : unit.priceUsd.value,
          priceOnRequest: decision.isPriceOnRequest,
          lengthFt: unit.lengthFt.value,
          slideouts: unit.slideouts.value,
          sleeps: unit.sleeps.value,
          condition: unit.condition,
          location: `${unit.dealer.city}, ${unit.dealer.state}`,
        })),
      });
    },
  );

  server.registerTool(
    "luxury_concierge_guide",
    {
      title: "Luxury Concierge Guide",
      description: "Guide buyers seeking flagship comparisons, rare builds, factory orders, Private Collection selling, or Luxury Registry enrollment.",
      inputSchema: mcpSchema(guideSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const resp = runLuxuryConcierge({
        query: args.query,
        make: args.make,
        model: args.model,
        budgetMaxUsd: args.budget_max_usd,
        slides: args.slides,
      });
      return jsonResult(resp);
    },
  );

  return server;
}

export const matchRvLuxuryMcpHandler = createMcpHandler(() => createLuxuryMcpServer());
export const matchRvLuxuryMcpNodeHandler = toNodeHandler(matchRvLuxuryMcpHandler);
