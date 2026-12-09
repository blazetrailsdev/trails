import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Offset::Countish Specs", () => {
  useTestCase();

  const pagyClass = Pagy.Offset.Countish;

  it("composes page param with count", () => {
    const pagy = new pagyClass({ count: 100 });
    const param = pagy.composePageParam(2);

    expect(param).toBeInstanceOf(Pagy.EscapedValue);
    expect(String(param)).toBe("2+100");
  });

  it("composes page param with default page 1", () => {
    const pagy = new pagyClass({ count: 50 });
    const param = pagy.composePageParam(null);

    expect(String(param)).toBe("1+50");
  });

  it("composes page param with epoch", () => {
    const pagy = new pagyClass({ count: 100, epoch: 999 });
    const param = pagy.composePageParam(3);

    expect(String(param)).toBe("3+100+999");
  });
});
