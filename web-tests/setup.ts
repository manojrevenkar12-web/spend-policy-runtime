import { afterEach } from "vitest";

// Component tests clean up after themselves; node tests have no DOM to clean.
afterEach(async () => {
  if (typeof document !== "undefined") (await import("@testing-library/react")).cleanup();
});
