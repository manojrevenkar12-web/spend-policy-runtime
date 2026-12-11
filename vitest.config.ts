import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // The employee app is written against react-native; its tests render it through react-native-web.
  resolve: { alias: { "@": resolve(__dirname, "."), "react-native": "react-native-web" } },
  test: {
    globals: true,
    environmentMatchGlobs: [["web-tests/**", "jsdom"], ["mobile/**", "jsdom"]],
    include: ["tests/**/*.test.ts", "web-tests/**/*.test.tsx", "mobile/**/*.test.tsx"],
    setupFiles: ["./web-tests/setup.ts"],
    testTimeout: 30000,
  },
});
