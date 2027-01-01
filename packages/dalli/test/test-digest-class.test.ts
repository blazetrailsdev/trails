import "./helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Client } from "../lib/client.js";

describe("Digest class", () => {
  it("raises error with invalid digest_class", () => {
    // @ts-expect-error raises ArgumentError
    expect(() => new Client("foo", { expiresIn: 10, digestClass: Object })).toThrow(ArgumentError);
  });
});
