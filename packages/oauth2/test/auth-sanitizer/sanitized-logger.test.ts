import { beforeEach, describe, expect, it, vi } from "vitest";
import "@blazetrails/date";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { AUTH_SANITIZER as Sanitizer } from "../../lib/auth-sanitizer.js";
import type { SanitizedLogger } from "../../lib/auth-sanitizer/sanitized-logger.js";

class BareLogger {
  readonly messages: unknown[] = [];

  add(_severity: unknown, message: unknown = null, _progname: unknown = null): void {
    this.messages.push(message);
  }

  debug(msg: unknown = null, block?: () => unknown): void {
    this.messages.push(block ? block() : msg);
  }
}

describe("Auth::Sanitizer::SanitizedLogger", () => {
  let io: StringIO;
  let underlying: Logger;
  let logger: SanitizedLogger;
  let bareLogger: BareLogger;
  beforeEach(() => {
    io = new StringIO();
    underlying = new Logger(io);
    logger = new Sanitizer.SanitizedLogger(underlying);
    bareLogger = new BareLogger();
  });

  describe("#initialize", () => {
    it("accepts custom filtered_keys and label", () => {
      const custom = new Sanitizer.SanitizedLogger(underlying, {
        filteredKeys: ["my_secret"],
        label: "[GONE]",
      });
      expect(custom).toBeInstanceOf(Sanitizer.SanitizedLogger);
    });
  });

  describe("#add", () => {
    it("sanitizes message and progname without a block", () => {
      logger.add(Logger.DEBUG, "access_token=abc123", "progname");
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });

    it("sanitizes the block payload and message/progname when given a block", () => {
      logger.add(Logger.DEBUG, null, null, () => "access_token=abc123");
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });
  });

  describe("#<<", () => {
    it("sanitizes and appends a raw string to the underlying logger", () => {
      logger.append("access_token=abc123");
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });
  });

  describe("severity methods", () => {
    for (const level of ["debug", "info", "warn", "error", "fatal", "unknown"] as const) {
      describe(`#${level}`, () => {
        it("sanitizes a string progname", () => {
          logger[level]("access_token=abc123");
          io.rewind();
          const content = io.read();
          expect(content).toContain("[FILTERED]");
          expect(content).not.toContain("abc123");
        });

        it("sanitizes a block payload", () => {
          logger[level](null, () => "access_token=abc123");
          io.rewind();
          const content = io.read();
          expect(content).toContain("[FILTERED]");
          expect(content).not.toContain("abc123");
        });
      });
    }
  });

  describe("sanitization patterns", () => {
    it("redacts Authorization header values", () => {
      logger.debug("Authorization: Bearer super-secret-token");
      io.rewind();
      const content = io.read();
      expect(content).toContain('"[FILTERED]"');
      expect(content).not.toContain("super-secret-token");
    });

    it("redacts JSON key-value pairs for configured keys", () => {
      logger.debug('{"access_token": "abc123"}');
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });

    it("redacts single-quoted JSON key-value pairs", () => {
      logger.debug("{'client_secret': 'abc123'}");
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });

    it("redacts query-string / form-encoded values for configured keys", () => {
      logger.debug("access_token=abc123&foo=bar");
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });

    it("redacts Ruby 3.4+ Hash#inspect rocket pairs with quoted keys", () => {
      logger.debug('{"client_secret" => "abc123", "grant_type" => "refresh_token"}');
      io.rewind();
      const content = io.read();
      expect(content).toContain('"client_secret" => "[FILTERED]"');
      expect(content).not.toContain("abc123");
    });

    it("redacts Ruby 3.4+ Hash#inspect symbol shorthand pairs", () => {
      logger.debug('{refresh_token: "abc123", grant_type: "refresh_token"}');
      io.rewind();
      const content = io.read();
      expect(content).toContain('refresh_token: "[FILTERED]"');
      expect(content).not.toContain("abc123");
    });

    it("redacts pre-3.4 Hash#inspect rocket pairs without spaces", () => {
      logger.debug('{"client_secret"=>"abc123"}');
      io.rewind();
      const content = io.read();
      expect(content).toContain("[FILTERED]");
      expect(content).not.toContain("abc123");
    });

    it("redacts pre-3.4 Hash#inspect symbol rocket pairs without mangling", () => {
      logger.debug('{:refresh_token=>"abc123"}');
      io.rewind();
      const content = io.read();
      expect(content).toContain(':refresh_token=>"[FILTERED]"');
      expect(content).not.toContain("abc123");
    });

    it("redacts case-insensitively in inspect pairs", () => {
      logger.debug('{"Client_Secret" => "abc123"}');
      io.rewind();
      expect(io.read()).not.toContain("abc123");
    });

    it("does not raise on invalid UTF-8 in a message", () => {
      const message = "refresh_token=abc123\udcff\udcfe";
      expect(() => logger.debug(message)).not.toThrow();
      io.rewind();
      expect(io.read()).not.toContain("abc123");
    });

    it("passes non-String messages through unchanged", () => {
      expect(() => logger.debug(42)).not.toThrow();
    });

    it("does not redact values for non-configured keys", () => {
      logger.debug("foo=bar");
      io.rewind();
      expect(io.read()).toContain("foo=bar");
    });
  });

  describe("#close", () => {
    it("delegates to the underlying logger when supported", () => {
      const close = vi.spyOn(underlying, "close");
      logger.close();
      expect(close).toHaveBeenCalledOnce();
    });

    it("does nothing when the underlying logger does not respond to #close", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(() => silent.close()).not.toThrow();
    });
  });

  describe("#formatter", () => {
    it("delegates to the underlying logger when supported", () => {
      expect(logger.formatter).toBe(underlying.formatter);
    });

    it("returns nil when the underlying logger does not respond to #formatter", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(silent.formatter).toBeNull();
    });
  });

  describe("#formatter=", () => {
    it("delegates to the underlying logger when supported", () => {
      const fmt = (_s: string, _d: unknown, _p: unknown, msg: unknown) => msg as string;
      logger.formatter = fmt;
      expect(underlying.formatter).toBe(fmt);
    });

    it("does nothing when the underlying logger does not respond to #formatter=", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(() => (silent.formatter = () => "")).not.toThrow();
    });
  });

  describe("#level", () => {
    it("delegates to the underlying logger when supported", () => {
      expect(logger.level).toBe(underlying.level);
    });

    it("returns nil when the underlying logger does not respond to #level", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(silent.level).toBeNull();
    });
  });

  describe("#level=", () => {
    it("delegates to the underlying logger when supported", () => {
      logger.level = Logger.WARN;
      expect(underlying.level).toBe(Logger.WARN);
    });

    it("does nothing when the underlying logger does not respond to #level=", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(() => (silent.level = Logger.WARN)).not.toThrow();
    });
  });

  describe("#progname", () => {
    it("delegates to the underlying logger when supported", () => {
      underlying.progname = "myapp";
      expect(logger.progname).toBe("myapp");
    });

    it("returns nil when the underlying logger does not respond to #progname", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(silent.progname).toBeNull();
    });
  });

  describe("#progname=", () => {
    it("delegates to the underlying logger when supported", () => {
      logger.progname = "myapp";
      expect(underlying.progname).toBe("myapp");
    });

    it("does nothing when the underlying logger does not respond to #progname=", () => {
      const silent = new Sanitizer.SanitizedLogger(bareLogger);
      expect(() => (silent.progname = "myapp")).not.toThrow();
    });
  });

  describe("#respond_to_missing?", () => {
    it("returns true for methods the underlying logger responds to", () => {
      expect(rbObjRespondTo(logger, "reopen")).toBe(true);
    });

    it("returns false for methods neither the wrapper nor the underlying logger have", () => {
      expect(rbObjRespondTo(logger, "nonexistentMethodXyz")).toBe(false);
    });
  });

  describe("#method_missing", () => {
    it("delegates unknown methods to the underlying logger", () => {
      const reopen = vi.spyOn(underlying, "reopen");
      (logger as unknown as Logger).reopen(io);
      expect(reopen).toHaveBeenCalledExactlyOnceWith(io);
    });

    it("raises NoMethodError for methods neither logger supports", () => {
      expect(() => rbFSend(logger, "nonexistentMethodXyz")).toThrow(NoMethodError);
    });
  });
});
