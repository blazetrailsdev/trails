import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Order } from "../lib/order.js";

describe("GearedPagination::OrderTest", () => {
  it("invalid direction", async () => {
    const error = await assertRaises([ArgumentError], {}, () => {
      new Order({ attribute: "number", direction: null as never });
    });
    expect((error as Error).message).toBe(
      "Invalid direction for order on :number: expected :asc or :desc, got nil",
    );
  });

  it("asc?", () => {
    expect(new Order({ attribute: "number", direction: "asc" }).isAsc()).toBeTruthy();
    expect(new Order({ attribute: "number", direction: "desc" }).isAsc()).toBeFalsy();
  });

  it("desc?", () => {
    expect(new Order({ attribute: "number", direction: "asc" }).isDesc()).toBeFalsy();
    expect(new Order({ attribute: "number", direction: "desc" }).isDesc()).toBeTruthy();
  });

  it("wrap many", () => {
    expect(Order.wrapMany("number")).toEqual([new Order({ attribute: "number" })]);

    expect(Order.wrapMany(["number", "id"])).toEqual([
      new Order({ attribute: "number" }),
      new Order({ attribute: "id" }),
    ]);

    expect(Order.wrapMany({ number: "desc" })).toEqual([
      new Order({ attribute: "number", direction: "desc" }),
    ]);

    expect(Order.wrapMany(["number", { id: "desc" }])).toEqual([
      new Order({ attribute: "number" }),
      new Order({ attribute: "id", direction: "desc" }),
    ]);
  });
});
