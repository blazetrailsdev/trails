/* eslint-disable @typescript-eslint/no-explicit-any */
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AASM, Configuration } from "../../lib/aasm.js";
import "../support/receive.js";
import "../test-helper.js";

describe("warns when overrides a method", () => {
  beforeEach(() => {
    Configuration.hideWarnings = false;
  });

  afterEach(() => {
    Configuration.hideWarnings = true;
  });

  class Clumsy {
    static readonly [classModule] = true;

    static included(base: any): void {
      include(base, AASM);

      base.aasm((aasm: any) => {
        aasm.state("valid");
        aasm.event("save", () => {});
      });
    }
  }

  class WithEnumBase {
    static readonly [classModule] = true;

    static included(base: any): void {
      include(base, AASM);
      Object.defineProperty(base, "definedEnums", {
        get: () => ({ state: { valid: 0, invalid: 1 } }),
      });
      base.aasm({ enum: true }, (aasm: any) => {
        aasm.state("valid");
        aasm.event("save", () => {});
      });
    }
  }

  describe("state", () => {
    it("should log to warn", () => {
      const baseKlass = (() =>
        class {
          isValid() {}
        })();
      expect(Logger.prototype).toReceive("warn", { with: [": overriding method 'isValid'!"] });
      include(baseKlass, Clumsy);
    });
  });

  describe("enum", () => {
    it("should not log to warn", () => {
      const enumBaseKlass = (() =>
        class {
          isValid() {}
        })();
      expect(Logger.prototype).toReceive("warn", { times: 0 });
      include(enumBaseKlass, WithEnumBase);
    });
  });

  describe("event", () => {
    describe("may?", () => {
      it("should log to warn", () => {
        const baseKlass = (() =>
          class {
            maySave() {}
            saveBang() {}
            save() {}
          })();
        expect(Logger.prototype).toReceive("warn", {
          times: 3,
          calls: (message) => {
            expect([
              ": overriding method 'maySave'!",
              ": overriding method 'saveBang'!",
              ": overriding method 'save'!",
            ]).toContain(message);
          },
        });
        include(baseKlass, Clumsy);
      });
    });
  });
});
