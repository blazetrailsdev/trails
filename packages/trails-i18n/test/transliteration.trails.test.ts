import { describe, expect, it } from "vitest";
import { Russian, Ukrainian } from "../lib/transliteration.js";

describe("Transliteration", () => {
  const rules = { Russian: Russian.rule(), Ukrainian: Ukrainian.rule() };

  it.each(Object.entries(rules))("%s answers an empty string for nil", (_name, rule) => {
    expect(rule(null)).toBe("");
  });

  it.each(Object.entries(rules))("%s keeps every character it has no rule for", (_name, rule) => {
    expect(rule("да\r\u2028\u2029😀")).toBe("da\r\u2028\u2029😀");
  });

  it("drops a line feed only where Ruby does", () => {
    expect(rules.Russian("да\nда")).toBe("dada");
    expect(rules.Ukrainian("да\nда")).toBe("da\nda");
  });
});
