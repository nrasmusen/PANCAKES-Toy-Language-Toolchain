// Smoke test: proves Vitest and TypeScript are wired up.
// Delete this once real tests exist (e.g. the Phase 1 "PUSH 2, PUSH 3, ADD" test).
import { describe, it, expect } from "vitest";

describe("tooling", () => {
  it("runs a TypeScript test", () => {
    const sum: number = 2 + 3;
    expect(sum).toBe(5);
  });
});
