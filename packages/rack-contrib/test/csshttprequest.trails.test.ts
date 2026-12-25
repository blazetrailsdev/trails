import { describe, expect, it } from "vitest";
import { CSSHTTPRequest } from "../lib/csshttprequest/csshttprequest.js";

describe("CSSHTTPRequest.encode", () => {
  it("quotes the string in one rule", () => {
    expect(CSSHTTPRequest.encode("a b'é")).toBe("#c0{background:url(data:,a%20b%27%C3%A9);}\n");
  });

  it("splits a long string into numbered rules of 1994 characters", () => {
    const rules = CSSHTTPRequest.encode("x".repeat(1994 * 2 + 1)).split("\n");
    expect(rules).toEqual([
      `#c0{background:url(data:,${"x".repeat(1994)});}`,
      `#c1{background:url(data:,${"x".repeat(1994)});}`,
      "#c2{background:url(data:,x);}",
      "",
    ]);
  });

  it("answers nothing for an empty string", () => {
    expect(CSSHTTPRequest.encode("")).toBe("");
  });
});
