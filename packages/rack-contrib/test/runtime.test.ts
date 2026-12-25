/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors the `if Rack.release < "3"` arms of the spec */
import { release, type RackApp } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import { Runtime } from "../lib/contrib/runtime.js";

describe("Rack::Runtime", () => {
  it("exists and sets X-Runtime header", async () => {
    const app: RackApp = async (_env) => [200, { "Content-Type": "text/plain" }, "Hello, World!"];
    const response = await new Runtime(app).call({});
    if (release() < "3") {
      expect(hashAref(response[1], "X-Runtime")).toMatch(/[\d.]+/);
    } else {
      expect(hashAref(response[1], "x-runtime")).toMatch(/[\d.]+/);
    }
  });
});
