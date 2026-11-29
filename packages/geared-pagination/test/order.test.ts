import { ArgumentError } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { Order } from "../lib/order.js";

describe("GearedPagination::OrderTest", () => {
  it("invalid direction", () => {
    let error: unknown;
    try {
      new Order({ attribute: "number", direction: null as never });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ArgumentError);
    expect((error as Error).message).toBe(
      "Invalid direction for order on :number: expected :asc or :desc, got nil",
    );
  });

  it("asc?", () => {
    expect(new Order({ attribute: "number", direction: "asc" }).isAsc()).toBe(true);
    expect(new Order({ attribute: "number", direction: "desc" }).isAsc()).toBe(false);
  });

  it("desc?", () => {
    expect(new Order({ attribute: "number", direction: "asc" }).isDesc()).toBe(false);
    expect(new Order({ attribute: "number", direction: "desc" }).isDesc()).toBe(true);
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
