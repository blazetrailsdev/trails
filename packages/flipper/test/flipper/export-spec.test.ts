import { uniq } from "@blazetrails/ruby-compat/array";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.Export;

describe("Flipper::Export", () => {
  it("can initialize", () => {
    const export_ = new describedClass({ contents: "{}", format: "json", version: 1 });
    expect(export_.contents).toEqual("{}");
    expect(export_.format).toEqual("json");
    expect(export_.version).toEqual(1);
  });

  it("raises not implemented for features", () => {
    const export_ = new describedClass({ contents: "{}", format: "json", version: 1 });
    expect(() => export_.features()).toThrow(NotImplementedError);
  });

  it("has the same hash as an equal export", () => {
    const export_ = new describedClass({ contents: "{}", format: "json", version: 1 });
    const other = new describedClass({ contents: "{}", format: "json", version: 1 });
    expect(export_.hash()).toEqual(other.hash());
    expect(uniq([export_, other]).length).toEqual(1);
  });
});
