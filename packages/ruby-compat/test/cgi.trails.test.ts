import { describe, expect, it } from "vitest";
import { CGI } from "../lib/cgi.js";

describe("CGI", () => {
  it("escape leaves ~ and escapes *, then turns spaces into +, as cgi/util.rb:14 does", () => {
    expect(CGI.escape("John Doe-Smith/Jones~*")).toBe("John+Doe-Smith%2FJones~%2A");
    expect(CGI.escape("é")).toBe("%C3%A9");
  });

  it("escape writes each UTF-8 byte, an astral character's four and an invalid one included", () => {
    expect(CGI.escape("a b")).toBe("a+b");
    expect(CGI.escape("\u{1f600} \n")).toBe("%F0%9F%98%80+%0A");
    expect(CGI.escape("h\udce9 l")).toBe("h%E9+l");
  });

  it("unescape decodes + and %XX runs and leaves a malformed % alone", () => {
    expect(CGI.unescape("John+Doe-Smith%2FJones")).toBe("John Doe-Smith/Jones");
    expect(CGI.unescape("%C3%A9")).toBe("é");
    expect(CGI.unescape("100%zz")).toBe("100%zz");
  });
});
