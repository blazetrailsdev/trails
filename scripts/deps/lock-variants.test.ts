import { describe, expect, it } from "vitest";

import { REPAIR, splitPackages } from "./lock-variants.js";
import { snapshots } from "./workspace.js";

describe("pnpm-lock.yaml", () => {
  it("holds one vitest, and one vite besides vitepress's", async () => {
    const all = await snapshots();
    expect(Object.keys(all).some((key) => key.startsWith("vite@"))).toBe(true);
    expect(Object.keys(all).some((key) => key.startsWith("vitest@"))).toBe(true);
    expect(splitPackages(all), REPAIR).toEqual([]);
  });
});

describe("splitPackages", () => {
  const vitepress = { "vitepress@1.6.4(x@1.0.0)": { dependencies: { vite: "5.4.21(y@1.0.0)" } } };

  it("names two vite versions and the vitest variants that differ only in that peer", () => {
    expect(
      splitPackages({
        ...vitepress,
        "vite@5.4.21(y@1.0.0)": {},
        "vite@8.4.4(y@1.0.0)": {},
        "vite@8.4.5(y@1.0.0)": {},
        "vitefu@1.1.2(vite@8.4.5)": {},
        "vitest@5.1.2(vite@8.4.4)": {},
        "vitest@5.1.2(vite@8.4.5)": {},
      }),
    ).toEqual([
      "vite: vite@8.4.4(y@1.0.0), vite@8.4.5(y@1.0.0)",
      "vitest: vitest@5.1.2(vite@8.4.4), vitest@5.1.2(vite@8.4.5)",
    ]);
  });

  it("lets only the vite vitepress depends on stand beside ours", () => {
    const ours = { "vite@8.4.5": {}, "vitest@5.1.2(vite@8.4.5)": {} };
    expect(splitPackages({ ...vitepress, "vite@5.4.21(y@1.0.0)": {}, ...ours })).toEqual([]);
    expect(splitPackages({ ...vitepress, "vite@7.1.0": {}, ...ours })).toEqual([
      "vite: vite@7.1.0, vite@8.4.5",
    ]);
  });

  it("counts vitepress's vite when vitest uses it too", () => {
    expect(
      splitPackages({
        "vitepress@2.0.0": { dependencies: { vite: "8.4.5" } },
        "vitest@5.1.2(vite@8.4.5)": { dependencies: { vite: "8.4.5" } },
        "vite@8.4.4": {},
        "vite@8.4.5": {},
      }),
    ).toEqual(["vite: vite@8.4.4, vite@8.4.5"]);
  });
});
