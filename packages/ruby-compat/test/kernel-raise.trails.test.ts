import { describe, expect, it } from "vitest";
import { TypeError } from "../lib/type-error.js";
import { excBacktrace, excSetBacktrace } from "../lib/backtrace-location.js";
import { rbMakeException } from "../lib/kernel-raise.js";

describe("rbMakeException", () => {
  const raised = (exc: Error): Error => rbMakeException(exc);

  it("answers the exception itself and keeps its backtrace", () => {
    const error = new Error("boom");
    const bt = excBacktrace(error);
    expect(raised(error)).toBe(error);
    expect(excBacktrace(error)).toEqual(bt);
  });

  it("answers what exception answers, with a backtrace from the raise site", () => {
    const answered = Object.create(Error.prototype) as Error;
    expect(excBacktrace(answered)).toBeNull();
    expect(raised(Object.assign(new Error(), { exception: () => answered }))).toBe(answered);
    expect(excBacktrace(answered)![0]).toMatch(/raised/);
  });

  it("sets a backtrace on an exception whose backtrace was set to nil", () => {
    const error = new Error("boom");
    excSetBacktrace(error, null);
    expect(raised(error)).toBe(error);
    expect(excBacktrace(error)![0]).toMatch(/raised/);
  });

  it("dups a frozen exception that has a backtrace, which the dup keeps", () => {
    const error = new Error("boom");
    excSetBacktrace(error, ["a.rb:1:in `a'"]);
    Object.freeze(error);
    const dup = raised(error);
    expect(dup).not.toBe(error);
    expect(dup).toBeInstanceOf(Error);
    expect(dup.message).toBe("boom");
    expect(excBacktrace(dup)).toEqual(["a.rb:1:in `a'"]);
  });

  it("answers a frozen exception with no backtrace itself", () => {
    const error = Object.freeze(Object.create(Error.prototype) as Error);
    expect(raised(error)).toBe(error);
    expect(excBacktrace(error)).toBeNull();
  });

  it("raises TypeError when exception answers anything else", () => {
    const error = Object.assign(new Error(), { exception: () => 1 });
    expect(() => rbMakeException(error)).toThrow(TypeError);
    expect(() => rbMakeException(error)).toThrow("exception object expected");
  });
});
