import { describe, expect, it } from "vitest";

import { ECOSYSTEMS, NOT_PORTS } from "../src/lib/ecosystems";
import { publishedPackages } from "../src/lib/parity";

describe("the /loves-rails ecosystems", () => {
  it("lists every published package once, or names it as not a port", async () => {
    const published = (await publishedPackages()).map((p) => p.dir);
    const listed = [...ECOSYSTEMS.flatMap((e) => e.packages), ...NOT_PORTS];
    expect([...listed].sort()).toEqual([...published].sort());
  });
});
