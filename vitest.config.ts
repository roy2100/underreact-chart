import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "underreact-chart/svg": path.resolve(import.meta.dirname, "src/svg.ts"),
      "underreact-chart": path.resolve(import.meta.dirname, "src/index.ts"),
    },
  },
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
