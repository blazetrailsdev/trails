import { afterEach, describe, expect, it, vi } from "vitest";
import { manifestPath, setManifestDir } from "./manifest-dir.mjs";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("manifestPath", () => {
  it("moves the generated manifests under PARITY_OUTPUT_DIR and leaves the committed ones", () => {
    setManifestDir("/repo/eslint");
    vi.stubEnv("PARITY_OUTPUT_DIR", "");
    expect(manifestPath("rails-private-methods.json")).toBe(
      "/repo/eslint/rails-private-methods.json",
    );
    vi.stubEnv("PARITY_OUTPUT_DIR", "/out/thor");
    expect(manifestPath("rails-private-methods.json")).toBe(
      "/out/thor/eslint/rails-private-methods.json",
    );
    expect(manifestPath("rails-deprecated-methods.json")).toBe(
      "/repo/eslint/rails-deprecated-methods.json",
    );
  });
});
