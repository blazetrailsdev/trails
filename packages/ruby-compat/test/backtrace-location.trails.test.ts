import { describe, expect, it } from "vitest";
import { TypeError } from "../lib/type-error.js";
import { getPath } from "../lib/fs-adapter.js";
import { Thread, rbIterBreakValue } from "../lib/thread.js";
import {
  Location,
  excBacktrace,
  excBacktraceLocations,
  excSetBacktrace,
  rbMakeException,
} from "../lib/backtrace-location.js";

describe("Thread::Backtrace::Location", () => {
  it("reads the label, lineno and column of a V8 frame", () => {
    const loc = new Location(
      "    at Base._app_views_posts_show (eval at compile (x.js:1:2), <anonymous>:3:11)",
    );
    expect(loc.label).toBe("_app_views_posts_show");
    expect(loc.lineno).toBe(3);
    expect(loc.column).toBe(11);
    expect(loc.path).toBe("(eval at compile (x.js:1:2))");
    expect(loc.toString()).toBe("(eval at compile (x.js:1:2)):3:in `_app_views_posts_show'");
  });

  it("reads a SpiderMonkey or JavaScriptCore frame", () => {
    const loc = new Location("inner@/app/views/posts/index.html.tse.js?1:4:25");
    expect([loc.label, loc.path, loc.lineno, loc.column]).toEqual([
      "inner",
      "/app/views/posts/index.html.tse.js?1",
      4,
      25,
    ]);
    expect(new Location("async*window.r<@/a.js:3:8").label).toBe("r");
    expect(new Location("global code@/a.js:1:2").label).toBeNull();
    expect(new Location("get foo@/a.js:1:2").label).toBe("foo");
    expect(new Location("set foo@/a.js:1:2").label).toBe("foo=");
    expect(new Location("promise callback*f@/a.js:1:2").label).toBe("f");
    expect(new Location("setTimeout handler*@/a.js:1:2").label).toBeNull();
    expect(new Location("outer/inner@/a.js:1:2").label).toBe("inner");
    const native = new Location("forEach@[native code]");
    expect([native.label, native.path, native.lineno]).toEqual(["forEach", "[native code]", 0]);
  });

  it("keeps the frames of a non-V8 stack", () => {
    const error = new Error("x");
    error.stack = "inner@/a.js:4:25\n@/b.js:5:1\n";
    expect(excBacktrace(error)).toEqual(["/a.js:4:in `inner'", "/b.js:5:in unknown method"]);
  });

  it("does not read an @ in a V8 message as a frame", () => {
    const error = new Error("x");
    error.stack = "Error: mail\nuser@example.com\ngit@github.com:o/r.git\n    at f (/a.js:1:2)";
    expect(excBacktrace(error)).toEqual(["/a.js:1:in `f'"]);
  });

  it("answers a nil label and a 0 lineno for a frame with neither", () => {
    const loc = new Location("    at <anonymous>");
    expect(loc.label).toBeNull();
    expect(loc.lineno).toBe(0);
  });

  it("reads the path of a named and an anonymous V8 frame", () => {
    expect(new Location("    at foo (/app/a.js:1:2)").path).toBe("/app/a.js");
    expect(new Location("    at async /app/b.js:3:4").path).toBe("/app/b.js");
    expect(new Location("    at file:///app/c.mjs:5:6").path).toBe("/app/c.mjs");
    expect(new Location("    at page (webpack-internal:///(app-pages)/x.js:7:8)").path).toBe(
      "webpack-internal:///(app-pages)/x.js",
    );
    expect(new Location("    at new Foo (/app/d.js:9:1)").path).toBe("/app/d.js");
    expect(new Location("    at eval (eval at compile (x.js:1:2), <anonymous>:3:11)").path).toBe(
      "(eval at compile (x.js:1:2))",
    );
    expect(new Location("    at <anonymous>").path).toBe("<anonymous>");
    expect(new Location("    at new Promise (<anonymous>)").path).toBe("<anonymous>");
  });

  it("hands a non-file module URL to the path adapter", () => {
    const adapter = getPath();
    const original = adapter.fileURLToPath;
    adapter.fileURLToPath = (url) =>
      url.startsWith("http://host/vfs/") ? `/${url.slice(16).split("?")[0]}` : url;
    try {
      expect(new Location("    at http://host/vfs/config/routes.ts?1:3:5").path).toBe(
        "/config/routes.ts",
      );
    } finally {
      adapter.fileURLToPath = original;
    }
  });
});

describe("Exception#backtrace_locations", () => {
  it("answers one Location per frame, skipping a multi-line message", () => {
    const exc = new Error("first\nsecond");
    exc.stack = "Error: first\nsecond\n    at foo (a.js:1:2)\n    at bar (b.js:3:4)";
    expect(excBacktraceLocations(exc)!.map((loc) => [loc.label, loc.lineno])).toEqual([
      ["foo", 1],
      ["bar", 3],
    ]);
  });

  it("answers nil for an exception with no backtrace", () => {
    const exc = new Error("x");
    exc.stack = undefined;
    expect(excBacktraceLocations(exc)).toBeNull();
  });
});

describe("Exception#backtrace", () => {
  it("answers one String per frame, or nil with no backtrace", () => {
    const exc = new Error("x");
    exc.stack = "Error: x\n    at foo (/a/b.ts:3:5)\n    at /a/c.ts:7:1";
    expect(excBacktrace(exc)).toEqual(excBacktraceLocations(exc)!.map(String));
    expect(excBacktrace(exc)).toHaveLength(2);
    exc.stack = undefined;
    expect(excBacktrace(exc)).toBeNull();
  });
});

describe("Exception#set_backtrace", () => {
  it("round-trips MRI-shaped frames through backtrace_locations", () => {
    const exc = new Error("boom");
    excSetBacktrace(exc, ["/app/a.rb:3:in `foo'", "/app/b.rb:7:in unknown method"]);
    const locations = excBacktraceLocations(exc)!;
    expect(locations.map((l) => [l.path, l.lineno, l.label])).toEqual([
      ["/app/a.rb", 3, "foo"],
      ["/app/b.rb", 7, null],
    ]);
    expect(locations.map(String)).toEqual([
      "/app/a.rb:3:in `foo'",
      "/app/b.rb:7:in unknown method",
    ]);
  });

  it("names a constructor frame initialize and an aliased frame by its definition", () => {
    expect(new Location("    at new Foo (/a.js:1:2)").label).toBe("initialize");
    expect(new Location("    at X.y [as z] (/a.js:1:2)").label).toBe("y");
    expect(new Location("    at get title [as title] (/a.js:1:2)").label).toBe("title");
    expect(new Location("    at set title [as title] (/a.js:1:2)").label).toBe("title=");
  });

  it("does not read the message header as a frame", () => {
    const exc = new Error("a.rb:1:in `f'");
    expect(excBacktraceLocations(exc)!.map(String)).not.toContain("Error: a.rb:1:in `f'");
  });

  it("replaces the frames and keeps the message line", () => {
    const exc = new Error("boom");
    excSetBacktrace(exc, ["at foo (a.js:1:2)", "at bar (b.js:3:4)"]);
    expect(exc.stack).toBe("Error: boom\n    at foo (a.js:1:2)\n    at bar (b.js:3:4)");
    expect(excBacktraceLocations(exc)!.map((loc) => loc.label)).toEqual(["foo", "bar"]);
  });

  it("dispatches to an exception's own backtrace and backtraceLocations", () => {
    const locations = [new Location("    at foo (a.js:1:2)")];
    class Proxy extends Error {
      backtrace(): string[] {
        return ["proxied"];
      }
      backtraceLocations(): Location[] {
        return locations;
      }
    }
    const exc = new Proxy("boom");
    expect(excBacktrace(exc)).toEqual(["proxied"]);
    expect(excBacktraceLocations(exc)).toBe(locations);
  });

  it("stores nil, wraps a String and keeps an Array of Strings", () => {
    const exc = new Error("x");
    expect(excSetBacktrace(exc, null)).toBeNull();
    expect(excBacktrace(exc)).toBeNull();
    expect(excSetBacktrace(exc, "a:1")).toEqual(["a:1"]);
    expect(excBacktrace(exc)).toEqual(["a:1"]);
    expect(excSetBacktrace(exc, ["a", "b"])).toEqual(["a", "b"]);
    expect(excBacktrace(exc)).toEqual(["a", "b"]);
  });

  it("raises TypeError for anything but an Array of Strings", () => {
    const exc = new Error("x");
    expect(() => excSetBacktrace(exc, 1 as never)).toThrow(TypeError);
    expect(() => excSetBacktrace(exc, ["a", 1] as never)).toThrow(
      "backtrace must be Array of String",
    );
  });
});

describe("rbMakeException", () => {
  const raised = (exc: unknown): Error => rbMakeException(exc);

  it("answers the exception itself and keeps its backtrace", () => {
    const error = new Error("boom");
    const bt = excBacktrace(error);
    expect(raised(error)).toBe(error);
    expect(excBacktrace(error)).toEqual(bt);
  });

  it("answers what exception answers, with a backtrace from the raise site", () => {
    const answered = Object.create(Error.prototype) as Error;
    expect(excBacktrace(answered)).toBeNull();
    expect(raised({ exception: () => answered })).toBe(answered);
    expect(excBacktrace(answered)![0]).toMatch(/raised/);
  });

  it("raises TypeError for anything but an exception", () => {
    expect(() => rbMakeException(1)).toThrow(TypeError);
    expect(() => rbMakeException({ exception: () => 1 })).toThrow("exception object expected");
  });
});

describe("Thread.each_caller_location", () => {
  function inner(): string[] {
    const labels: string[] = [];
    Thread.eachCallerLocation((location) => {
      labels.push(String(location.label));
    });
    return labels;
  }
  function outer(): string[] {
    return inner();
  }

  it("yields from the caller of the calling method", () => {
    expect(outer()[0]).toBe("outer");
  });

  it("stops the walk at rbIterBreakValue and answers its value", () => {
    let seen = 0;
    const result = Thread.eachCallerLocation<number>(() => {
      seen += 1;
      rbIterBreakValue(5);
    });
    expect(result).toBe(5);
    expect(seen).toBe(1);
  });
});
