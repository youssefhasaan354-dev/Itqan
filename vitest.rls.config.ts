import dns from "node:dns";
import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadLocalEnv } from "./scripts/env-loader";

dns.setDefaultResultOrder("ipv4first");
loadLocalEnv();

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/rls/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 120000,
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
