import { describe, expect, it, vi } from "vitest";
import { Logger } from "@blazetrails/activesupport";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { SilentLogger } from "../lib/silent-logger.js";

describe("Lograge::SilentLogger", () => {
  it("doesn't call base logger on either log method", () => {
    const baseLogger = new Logger(new StringIO());
    const silentLogger = new SilentLogger(baseLogger);
    for (const methodName of ["debug", "info", "warn", "error", "fatal", "unknown"] as const) {
      const method = vi.spyOn(baseLogger, methodName as "debug");

      silentLogger[methodName]();

      expect(method).not.toHaveBeenCalled();
    }
  });
});
