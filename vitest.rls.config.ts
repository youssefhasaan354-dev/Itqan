import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadLocalEnv } from "./scripts/env-loader";

loadLocalEnv();

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/rls/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
    sequence: {
      concurrent: false,
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
