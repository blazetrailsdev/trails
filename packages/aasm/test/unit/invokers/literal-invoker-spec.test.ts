/* eslint-disable @typescript-eslint/no-explicit-any */
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { describe, expect, it } from "vitest";
import { LiteralInvoker } from "../../../lib/core/invokers/literal-invoker.js";
import { double } from "../../support/double.js";
import "../../test-helper.js";

describe("LiteralInvoker", () => {
  function invoker(target: unknown, record: object = double(), args: unknown[] = []): any {
    return new LiteralInvoker(target, record, args);
  }

  describe("#may_invoke?", () => {
    describe("when subject is a Symbol", () => {
      it('then returns "true"', () => {
        expect(invoker("iAmSymbol").mayInvoke()).toBe(true);
      });
    });

    describe("when subject is a String", () => {
      it('then returns "true"', () => {
        expect(invoker("iAmString").mayInvoke()).toBe(true);
      });
    });

    describe("when subject is neither a String nor Symbol", () => {
      it('then returns "false"', () => {
        expect(invoker(double()).mayInvoke()).toBe(false);
      });
    });
  });

  describe("#log_failure", () => {
    it("then adds the subject to a failures buffer", () => {
      const target = () => false;
      const subject = invoker(target);
      subject.logFailure();

      expect(subject.failures).toEqual([target]);
    });
  });

  describe("#invoke_subject", () => {
    describe("when passing no arguments", () => {
      it("then correctly uses passed arguments", () => {
        const record = new (class {
          myMethod() {}
        })();
        const subject = invoker("myMethod", record, [1, 2, 3]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing variable number arguments", () => {
      it("then correctly uses passed arguments", () => {
        const record = new (class {
          myMethod(_a: any, _b: any, ..._c: any[]) {}
        })();
        const subject = invoker("myMethod", record, [1, 2, 3, 4, 5, 6]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing one or more arguments", () => {
      it("then correctly uses passed arguments", () => {
        const record = new (class {
          myMethod(_a: any, _b: any, _c: any) {}
        })();
        const subject = invoker("myMethod", record, [1, 2, 3, 4, 5, 6]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when record does not respond to subject", () => {
      it("then raises uses passed arguments", () => {
        const subject = invoker("myMethod", new (class {})());
        expect(() => subject.invokeSubject()).toThrow(NoMethodError);
      });
    });

    describe("when using optional keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        const record = new (class {
          myMethod(_a: any, { key: _key = 3 }: any = {}) {}
        })();
        const subject = invoker("myMethod", record, [1]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when using required keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        const record = new (class {
          myMethod(_a: any, { key: _key }: any) {}
        })();
        const subject = invoker("myMethod", record, [1, { key: 2 }]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });
  });
});
