import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { SafeJson } from "../../../lib/formatters/helpers/safe-json.js";

describe("Lograge::Formatters::Helpers::SafeJson", () => {
  it("keeps the colon of a String key and writes a Symbol key under its name", () => {
    const data = new Hash<unknown, unknown>().set(":)", ":(").set(Symbol.for("status"), 200);
    expect(SafeJson.dump(data as never)).toBe('{":)":":(","status":200}');
  });
});
