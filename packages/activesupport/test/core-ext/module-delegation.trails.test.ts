import { describe, expect, it } from "vitest";
import { callerLocations } from "../../lib/deprecation.js";
import { delegate } from "../../lib/module-ext.js";

class Place {
  street = "Paulista";
  get city(): string {
    return "Sao Paulo";
  }
}

class Someone {
  place: Place | null = null;
}

const WRITER_LINE = callerLocations(0, 1)[0].lineno + 1;
delegate.call(Someone.prototype, "street=", { to: "place" });
const GETTER_LINE = callerLocations(0, 1)[0].lineno + 1;
delegate.call(Someone.prototype, "city", { to: "place" });

function stackOf(block: () => unknown): string {
  try {
    block();
  } catch (e) {
    return (e as Error).stack!;
  }
  throw new Error("expected a raise");
}

describe("delegate call-site frames", () => {
  it("a raise through a delegated writer carries the delegate line", () => {
    const stack = stackOf(() => {
      (new Someone() as unknown as { street: string }).street = "x";
    });
    expect(stack).toContain(`module-delegation.trails.test.ts:${WRITER_LINE}`);
  });

  it("a raise through a delegated getter carries the delegate line", () => {
    const stack = stackOf(() => (new Someone() as unknown as { city: string }).city);
    expect(stack).toContain(`module-delegation.trails.test.ts:${GETTER_LINE}`);
  });
});
