import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["shared/**/*.test.ts", "convex/**/*.test.ts", "src/**/*.test.ts"], environment: "edge-runtime" },
});
