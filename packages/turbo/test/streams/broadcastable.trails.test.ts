import { describe, expect, it } from "vitest";
import { Broadcastable } from "../../lib/app/models/concerns/turbo/broadcastable.js";

describe("Broadcastable#broadcastRenderingWithDefaults", () => {
  it("names the record's local as render names the partial's", () => {
    const record = {
      modelName: { element: "line_item" },
      toPartialPath: () => "line_items/line_item",
    };
    const { broadcastRenderingWithDefaults } = Broadcastable;
    const options = broadcastRenderingWithDefaults.call(
      record as unknown as ThisParameterType<typeof broadcastRenderingWithDefaults>,
      {},
    );
    expect(options).toEqual({ locals: { lineItem: record }, partial: "line_items/line_item" });
  });
});
