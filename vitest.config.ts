import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // D221: the tests written before the sheet guard push bare jobs on purpose; the guard's own test switches it back on
    setupFiles: ["./tests/setup-sheet-guard.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
