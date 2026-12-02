import { describe, expect, it } from "vitest";
import { Cursor } from "../lib/cursor.js";

describe("GearedPagination::CursorTest", () => {
  it("from empty param", () => {
    expect(Cursor.fromParam(null)!.pageNumber()).toBe(1);
    expect(Cursor.fromParam(" ")!.pageNumber()).toBe(1);
  });

  it("from an invalid param", () => {
    expect(Cursor.fromParam("aGVsbG8K")!.pageNumber()).toBe(1);
    expect(Cursor.fromParam("\\o/ not base64")!.pageNumber()).toBe(1);
  });

  it("decode", () => {
    expect(Cursor.decode("eyJwYWdlX251bWJlciI6MX0=")!.pageNumber()).toBe(1);
  });

  it("encode", () => {
    expect(Cursor.encode({ pageNumber: 1 })).toBe("eyJwYWdlX251bWJlciI6MSwidmFsdWVzIjp7fX0=");
    expect(Cursor.encode({ pageNumber: 1, values: { number: 100 } })).toBe(
      "eyJwYWdlX251bWJlciI6MSwidmFsdWVzIjp7Im51bWJlciI6MTAwfX0=",
    );
  });

  it("page number", () => {
    expect(new Cursor({ pageNumber: 0 }).pageNumber()).toBe(1);
    expect(new Cursor({ pageNumber: 1 }).pageNumber()).toBe(1);
    expect(new Cursor({ pageNumber: 2 }).pageNumber()).toBe(2);
  });

  it("fetch", () => {
    expect(new Cursor({ pageNumber: 1, values: { number: 100 } }).fetch("number")).toBe(100);
  });

  it("include?", () => {
    const cursor = new Cursor({ pageNumber: 1, values: { number: 100 } });
    expect(cursor.isInclude("number")).toBeTruthy();
    expect(cursor.isInclude("foo")).toBeFalsy();
  });
});
