import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbStrDump } from "@blazetrails/ruby-compat/string/convert";
import { describe, expect, it } from "vitest";
import { RedactedDebugOutput } from "../../../../lib/adapters/http/redacted-debug-output.js";

describe("Flipper::Adapters::Http::RedactedDebugOutput", () => {
  const dumpedRequest = rbStrDump(
    "POST /features HTTP/1.1\r\n" +
      "Content-Type: application/json\r\n" +
      "Accept-Encoding: gzip\r\n" +
      "Flipper-Cloud-Token: super-secret-token\r\n" +
      "Authorization: Basic dXNlcjpwYXNz\r\n\r\n",
  );

  describe(".wrap", () => {
    it("returns nil for nil", () => {
      expect(RedactedDebugOutput.wrap(null)).toBeNull();
    });

    it("wraps a plain output object", () => {
      const output = new StringIO();
      expect(RedactedDebugOutput.wrap(output)).toBeInstanceOf(RedactedDebugOutput);
    });

    it("does not double-wrap", () => {
      const wrapped = RedactedDebugOutput.wrap(new StringIO());
      expect(RedactedDebugOutput.wrap(wrapped)).toBe(wrapped);
    });
  });

  describe(".redact", () => {
    const subject = () => RedactedDebugOutput.redact(dumpedRequest);

    it("redacts the flipper-cloud-token value", () => {
      expect(subject()).toContain("Flipper-Cloud-Token: [REDACTED]");
      expect(subject()).not.toContain("super-secret-token");
    });

    it("redacts the authorization value", () => {
      expect(subject()).toContain("Authorization: [REDACTED]");
      expect(subject()).not.toContain("dXNlcjpwYXNz");
    });

    it("leaves non-sensitive headers untouched", () => {
      expect(subject()).toContain("Content-Type: application/json");
      expect(subject()).toContain("Accept-Encoding: gzip");
    });

    it("is case-insensitive about header names", () => {
      const redacted = RedactedDebugOutput.redact(rbStrDump("flipper-cloud-token: secret\r\n"));
      expect(redacted).not.toContain("secret");
      expect(redacted).toContain("[REDACTED]");
    });

    it("handles raw CRLF separators too", () => {
      const redacted = RedactedDebugOutput.redact("Flipper-Cloud-Token: secret\r\nAccept: */*\r\n");
      expect(redacted).not.toContain("secret");
      expect(redacted).toContain("Accept: */*");
    });

    it("fully redacts values containing dump-escaped characters", () => {
      const request = rbStrDump('Flipper-Cloud-Token: se\tcr"et\r\nAccept: */*\r\n');
      const redacted = RedactedDebugOutput.redact(request);
      expect(redacted).toContain("Flipper-Cloud-Token: [REDACTED]");
      expect(redacted).not.toContain("cr");
      expect(redacted).toContain("Accept: */*");
    });

    it("returns non-string messages unchanged", () => {
      expect(RedactedDebugOutput.redact(null)).toBeNull();
      expect(RedactedDebugOutput.redact(42)).toEqual(42);
    });
  });

  describe("#<<", () => {
    it("writes redacted output to the wrapped object", () => {
      const output = new StringIO();
      const wrapped = new RedactedDebugOutput(output);
      wrapped.write(dumpedRequest);
      expect(output.string()).not.toContain("super-secret-token");
      expect(output.string()).not.toContain("dXNlcjpwYXNz");
      expect(output.string()).toContain("[REDACTED]");
    });

    it("returns self so writes can be chained", () => {
      const wrapped = new RedactedDebugOutput(new StringIO());
      expect(wrapped.write("anything")).toBe(wrapped);
    });
  });

  it("delegates unknown methods to the wrapped output", () => {
    const output = { write: () => {}, flush: () => "flushed" };
    const wrapped = new RedactedDebugOutput(output) as RedactedDebugOutput & typeof output;
    expect(wrapped.flush()).toEqual("flushed");
  });
});
