import { describe, it, expect } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Rescuable } from "../lib/rescuable.js";
import { Fanout } from "../lib/notifications/fanout.js";
import { numberToHuman } from "../lib/number-helper.js";

const { rescueFrom } = Rescuable.ClassMethods;

describe("raise sites Rails has and the port had dropped", () => {
  it("rescue_from raises without a handler", () => {
    expect(() => rescueFrom.call({ rescueHandlers: [] }, Error)).toThrow(
      new ArgumentError("Need a handler. Pass the with: keyword argument or provide a block."),
    );
    // @ts-expect-error Ruby raises ArgumentError: Need a handler
    expect(() => rescueFrom.call({ rescueHandlers: [] }, Error, { with: false })).toThrow(
      new ArgumentError("Need a handler. Pass the with: keyword argument or provide a block."),
    );
  });

  it("rescue_from raises on a key that is neither a class nor a String", () => {
    expect(() => rescueFrom.call({ rescueHandlers: [] }, 42 as never, { with: () => {} })).toThrow(
      new ArgumentError("42 must be an Exception class or a String referencing an Exception class"),
    );
    expect(() => rescueFrom.call({ rescueHandlers: [] }, () => true, { with: () => {} })).toThrow(
      ArgumentError,
    );
  });

  it("Fanout#subscribe raises on a pattern that is not a String, Regexp or nil", () => {
    expect(() => new Fanout().subscribe(42 as never, () => {})).toThrow(
      new ArgumentError("pattern must be specified as a String, Regexp or empty"),
    );
  });

  it("number_to_human raises on :units that is not a Hash or String", () => {
    expect(() => numberToHuman(1234, { units: 42 as never })).toThrow(
      new ArgumentError(":units must be a Hash or String translation scope."),
    );
  });
});
