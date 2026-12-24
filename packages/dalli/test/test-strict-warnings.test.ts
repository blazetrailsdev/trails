import { describe, expect, it, vi } from "vitest";
import { File } from "@blazetrails/ruby-compat/file";
import { Warning, warn } from "@blazetrails/ruby-compat/kernel-warn";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import "./helper.js";
import type { StrictWarnings } from "./support/strict-warnings.js";

const __dir__ = import.meta.dirname;
const strict = Warning as typeof Warning & typeof StrictWarnings;

function captureSubprocessIo(block: () => unknown): string {
  const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
  try {
    block();
    return write.mock.calls.join("");
  } finally {
    write.mockRestore();
  }
}

describe("StrictWarnings", () => {
  it("ignores an interpreter warning originating in a gem", () => {
    const msg =
      "/app/vendor/bundle/ruby/3.4.0/gems/json-2.21.2/lib/json/ext/generator/state.rb:73: " +
      "warning: method redefined; discarding old to_hash\n";
    const err = captureSubprocessIo(() => Warning.warn(msg));
    expect(err).toBe(msg);
  });

  it("raises for an interpreter warning originating in lib/", () => {
    const msg = `${File.expandPath("../lib/client.ts", __dir__)}:42: warning: assigned but unused variable\n`;
    const warning = vi.fn(() => Warning.warn(msg));
    expect(warning).toThrow(RuntimeError);
    expect(warning.mock.results[0].value.message).toBe(msg);
  });

  it("raises for an interpreter warning originating in test/", () => {
    const msg = `${File.expandPath("some-test.ts", __dir__)}:42: warning: shadowing outer local variable\n`;
    expect(() => Warning.warn(msg)).toThrow(RuntimeError);
  });

  it("raises for a Kernel#warn call from Dalli code", () => {
    expect(() => warn("no location prefix")).toThrow(RuntimeError);
  });

  describe("warning machinery frames", () => {
    it("skips RubyGems Kernel#warn shim frames", () => {
      expect(
        strict.isWarnMachineryFrame(
          "/opt/jruby-10.1.1.0/lib/ruby/stdlib/rubygems/core_ext/kernel_warn.rb",
        ),
      ).toBeTruthy();
    });

    it("skips interpreter-internal frames", () => {
      expect(strict.isWarnMachineryFrame("<internal:warning>")).toBeTruthy();
    });

    it("skips frames from the hook itself", () => {
      expect(
        strict.isWarnMachineryFrame(File.expandPath("support/strict-warnings.ts", __dir__)),
      ).toBeTruthy();
    });

    it("does not skip ordinary caller frames", () => {
      expect(
        strict.isWarnMachineryFrame(File.expandPath("../lib/rack/session/dalli.ts", __dir__)),
      ).toBeFalsy();
    });

    it("attributes through a shim frame to the real caller", () => {
      const shim = "/opt/ruby/rubygems/core_ext/kernel_warn.rb";
      const source = `(warn) => function warnViaShim(msg) {\n  warn(msg);\n}\n//# sourceURL=${shim}`;
      const warnViaShim = (0, eval)(source)(warn) as (msg: string) => void;
      expect(() => warnViaShim("routed through the shim")).toThrow(RuntimeError);
    });
  });

  it("passes through intentional deprecation warnings", () => {
    const err = captureSubprocessIo(() => Warning.warn("[DEPRECATION] this is intentional\n"));
    expect(err).toBe("[DEPRECATION] this is intentional\n");
  });

  describe("source attribution", () => {
    it("recognizes a relative path under test/ as ours", () => {
      expect(strict.isOwnSource("test/test-strict-warnings.test.ts")).toBeTruthy();
    });

    it("recognizes a relative path under lib/ as ours", () => {
      expect(strict.isOwnSource("lib/client.ts")).toBeTruthy();
    });

    it("recognizes an absolute path under lib/ as ours", () => {
      expect(strict.isOwnSource(File.expandPath("../lib/client.ts", __dir__))).toBeTruthy();
    });

    it("does not claim a relative path outside the repository", () => {
      expect(strict.isOwnSource("../elsewhere/lib/thing.rb")).toBeFalsy();
    });

    it("does not claim a gem path", () => {
      expect(
        strict.isOwnSource("/app/vendor/bundle/gems/json-2.21.2/lib/json/ext/generator/state.rb"),
      ).toBeFalsy();
    });
  });

  it("does not treat a path merely containing the repo name as ours", () => {
    const msg = "/somewhere/else/dalli-mimic/lib/thing.rb:1: warning: nope\n";
    const err = captureSubprocessIo(() => Warning.warn(msg));
    expect(err).toBe(msg);
  });
});
