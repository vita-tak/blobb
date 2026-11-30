import { defineConfig } from "vitest/config";

export default defineConfig({
  // Reuses the "@/*" path from tsconfig.json so the alias is defined in one place.
  resolve: { tsconfigPaths: true },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
