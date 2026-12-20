import { Logger } from "@blazetrails/ruby-compat/logger";
import { env, setEnv, stderr } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { Listen } from "../../lib/listen.js";

describe("logger.rb", () => {
  let origLogger: Logger;

  beforeEach(() => {
    origLogger = Listen.logger();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Listen.setLogger(origLogger);
  });

  describe("Listen.logger", () => {
    const ENV_VARIABLE_NAME = "LISTEN_GEM_DEBUGGING";

    let logger: Logger;
    let origDebuggingEnvVariable: string | undefined;

    beforeEach(() => {
      logger = new Logger(null);
      origDebuggingEnvVariable = env[ENV_VARIABLE_NAME];
    });

    afterEach(() => {
      setEnv(ENV_VARIABLE_NAME, origDebuggingEnvVariable);
    });

    describe("logger=", () => {
      it("allows the logger to be set", () => {
        Listen.setLogger(logger);
        expect(Listen.logger()).toBe(logger);
      });

      it("allows nil to be set (implying default logger)", () => {
        Listen.setLogger(null);
        expect(Listen.logger()).toBeInstanceOf(Logger);
      });
    });

    describe("logger", () => {
      beforeEach(() => {
        Listen.setLogger(null);
      });

      it("returns default logger if none set", () => {
        expect(Listen.logger()).toBeInstanceOf(Logger);
      });

      for (const envValue of ["debug", "DEBUG", "2", "level2", "2 "]) {
        it(`infers DEBUG level from ${ENV_VARIABLE_NAME}=${JSON.stringify(envValue)}`, () => {
          setEnv(ENV_VARIABLE_NAME, envValue);
          expect(Listen.logger().level).toBe(Logger.DEBUG);
        });
      }

      for (const envValue of [
        "info",
        "INFO",
        "true",
        " true",
        "TRUE",
        "TRUE ",
        "yes",
        "YES",
        " yesss!",
        "1",
        "level1",
      ]) {
        it(`infers INFO level from ${ENV_VARIABLE_NAME}=${JSON.stringify(envValue)}`, () => {
          setEnv(ENV_VARIABLE_NAME, envValue);
          expect(Listen.logger().level).toBe(Logger.INFO);
        });
      }

      for (const envValue of ["warn", "WARN", " warn", "warning"]) {
        it(`infers WARN level from ${ENV_VARIABLE_NAME}=${JSON.stringify(envValue)}`, () => {
          setEnv(ENV_VARIABLE_NAME, envValue);
          expect(Listen.logger().level).toBe(Logger.WARN);
        });
      }

      for (const envValue of ["error", "ERROR", "OTHER"]) {
        it(`infers ERROR level from ${ENV_VARIABLE_NAME}=${JSON.stringify(envValue)}`, () => {
          setEnv(ENV_VARIABLE_NAME, envValue);
          expect(Listen.logger().level).toBe(Logger.ERROR);
        });
      }

      for (const envValue of ["fatal", "FATAL", " fatal"]) {
        it(`infers FATAL level from ${ENV_VARIABLE_NAME}=${JSON.stringify(envValue)}`, () => {
          setEnv(ENV_VARIABLE_NAME, envValue);
          expect(Listen.logger().level).toBe(Logger.FATAL);
        });
      }
    });
  });

  describe("Listen.adapter_warn_behavior", () => {
    let message: string;
    let warn: MockInstance<(chunk: string) => boolean>;
    const subject = () => Listen.adapterWarn(message);

    beforeEach(() => {
      message = "warning message";
      warn = vi.spyOn(stderr, "write").mockImplementation(() => true);
    });

    afterEach(() => {
      Listen.setAdapterWarnBehavior(":warn");
    });

    it("defaults to :warn", () => {
      expect(Listen.adapterWarnBehavior()).toBe(":warn");

      subject();

      expect(warn).toHaveBeenCalledWith(`${message}\n`);
    });

    it("allows the adapter_warn_behavior to be set to :log", () => {
      Listen.setAdapterWarnBehavior(":log");
      const logWarn = vi.spyOn(Listen.logger(), "warn");

      subject();

      expect(logWarn).toHaveBeenCalledWith(message);
    });

    for (const [behavior, label] of [
      [":silent", "silent"],
      [null, ""],
      [false, "false"],
    ] as const) {
      it(`allows the adapter_warn_behavior to be set to ${label} to silence the warnings`, () => {
        Listen.setAdapterWarnBehavior(behavior);
        const logWarn = vi.spyOn(Listen.logger(), "warn");

        subject();

        expect(logWarn).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
      });
    }

    describe("when LISTEN_GEM_ADAPTER_WARN_BEHAVIOR is set to 'log'", () => {
      let origDebuggingEnvVariable: string | undefined;

      beforeEach(() => {
        origDebuggingEnvVariable = env["LISTEN_GEM_ADAPTER_WARN_BEHAVIOR"];
        setEnv("LISTEN_GEM_ADAPTER_WARN_BEHAVIOR", "log");
      });

      afterEach(() => {
        setEnv("LISTEN_GEM_ADAPTER_WARN_BEHAVIOR", origDebuggingEnvVariable);
      });

      for (const [behavior, label] of [
        [":silent", ":silent"],
        [null, "nil"],
        [false, "false"],
        [":warn", ":warn"],
      ] as const) {
        it(`respects the environment variable over ${label}`, () => {
          Listen.setAdapterWarnBehavior(behavior);
          const logWarn = vi.spyOn(Listen.logger(), "warn");

          subject();

          expect(logWarn).toHaveBeenCalledWith(message);
        });
      }

      it("respects the environment variable over a callable config", () => {
        Listen.setAdapterWarnBehavior((_message: string) => ":warn");
        const logWarn = vi.spyOn(Listen.logger(), "warn");

        subject();

        expect(logWarn).toHaveBeenCalledWith(message);
      });
    });

    describe("when adapter_warn_behavior is set to a callable object like a proc", () => {
      beforeEach(() => {
        Listen.setAdapterWarnBehavior((message: string) => {
          if (/USE warn/.test(message)) return ":warn";
          if (/USE log/.test(message)) return ":log";
          if (/USE silent/.test(message)) return ":silent";
          if (/USE false/.test(message)) return false;
          if (/USE nil/.test(message)) return null;
          return true;
        });
      });

      for (const behavior of ["true", ":warn"]) {
        describe(`when the message matches a ${behavior} pattern`, () => {
          it("respects :warn", () => {
            message = `USE ${behavior}`;

            subject();

            expect(warn).toHaveBeenCalledWith(`${message}\n`);
          });
        });
      }

      describe("when the message matches a :silent pattern", () => {
        it("respects :silent", () => {
          message = "USE silent";

          subject();

          expect(warn).not.toHaveBeenCalledWith(`${message}\n`);
          expect(warn).not.toHaveBeenCalled();
        });
      });

      for (const behavior of ["false", "nil"]) {
        describe(`when the message matches a ${behavior} pattern`, () => {
          it("respects :silent", () => {
            message = `USE ${behavior}`;

            subject();

            expect(warn).not.toHaveBeenCalledWith(`${message}\n`);
            expect(warn).not.toHaveBeenCalled();
          });
        });
      }
    });
  });
});
