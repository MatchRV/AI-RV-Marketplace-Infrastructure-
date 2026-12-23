import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const empty = fileURLToPath(new URL("./test/synthetic-luxury-empty.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@workspace\/agent-core$/,
        replacement: fileURLToPath(new URL("../../lib/agent-core/src/index.ts", import.meta.url)),
      },
      {
        // Do not import the real dealer/VIN or manufacturer reference datasets.
        find: /^\.\/(dealer-registry|dealer-city-coords|vin-sleeps|manufacturer-spec-records)\.js$/,
        replacement: empty,
      },
      {
        // Nationwide catalog does not need the ZIP database or registration.
        find: /^\.\/zip-centroids$/,
        replacement: empty,
      },
    ],
  },
  test: {
    include: ["test/synthetic-luxury.isolated.ts", "test/home-inventory-summary.test.ts"],
    setupFiles: [],
    environment: "node",
    testTimeout: 15_000,
    hookTimeout: 15_000,
    fileParallelism: false,
    server: { deps: { inline: ["@workspace/agent-core"] } },
  },
});
