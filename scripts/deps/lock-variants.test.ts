import { describe, expect, it } from "vitest";

import { REPAIR, splitPackages } from "./lock-variants.js";
import { snapshots } from "./workspace.js";

describe("pnpm-lock.yaml", () => {
  it("holds one vitest, and one vite in each major", async () => {
    const all = await snapshots();
    expect(all.some((s) => s.startsWith("vite@"))).toBe(true);
    expect(all.some((s) => s.startsWith("vitest@"))).toBe(true);
    expect(splitPackages(all), REPAIR).toEqual([]);
  });
});

describe("splitPackages", () => {
  it("names two vite versions and the vitest variants that differ only in that peer", () => {
    expect(
      splitPackages([
        "vite@5.4.21(terser@5.47.1)",
        "vite@8.4.4(terser@5.47.1)",
        "vite@8.4.5(terser@5.47.1)",
        "vitefu@1.1.2(vite@8.4.5)",
        "vitest@5.1.2(vite@8.4.4)",
        "vitest@5.1.2(vite@8.4.5)",
      ]),
    ).toEqual([
      "vite 8: vite@8.4.4(terser@5.47.1), vite@8.4.5(terser@5.47.1)",
      "vitest: vitest@5.1.2(vite@8.4.4), vitest@5.1.2(vite@8.4.5)",
    ]);
  });

  it("lets vitepress keep a vite of another major", () => {
    expect(splitPackages(["vite@5.4.21", "vite@8.4.5", "vitest@5.1.2(vite@8.4.5)"])).toEqual([]);
  });
});
