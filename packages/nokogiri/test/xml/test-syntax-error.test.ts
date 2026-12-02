import { describe, expect, it } from "vitest";
import { XmlDocument } from "../../lib/xml/document.js";
import { SyntaxError } from "../../lib/xml/syntax-error.js";

describe("Nokogiri::XML::SyntaxError", () => {
  it(".new accepts a message", () => {
    const error = new SyntaxError("hello");
    expect(error.message).toBe("hello");
  });

  describe(".aggregate", () => {
    describe("when there are no errors", () => {
      it("returns nil", () => {
        expect(SyntaxError.aggregate([])).toBeNull();
      });
    });

    describe("when there is exactly one error", () => {
      it("returns the error", () => {
        const error = new SyntaxError("hello");
        expect(SyntaxError.aggregate([error])).toBe(error);
      });
    });

    describe("when there are multiple errors", () => {
      it("returns a new error with the messages of all errors", () => {
        const errors = [
          new SyntaxError("hello"),
          new SyntaxError("there"),
          new SyntaxError("world"),
        ];
        const aggregate = SyntaxError.aggregate(errors)!;
        expect(aggregate.toString()).toBe("Multiple errors encountered:\nhello\nthere\nworld");
      });
    });
  });

  it("describes the syntax error encountered", () => {
    const badDoc = XmlDocument.parse("test");
    const error = badDoc.errors[0];

    expect(error.message).toBe("1:1: FATAL: Start tag expected, '<' not found");
    expect(error.line).toBe(1);
    expect(error.column).toBe(1);
    expect(error.level).toBe(3);
    expect(error.path).toBeNull();
  });
});
