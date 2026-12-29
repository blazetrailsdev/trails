/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbProcLocation } from "@blazetrails/ruby-compat/method";
import { describe, expect, it } from "vitest";
import { ProcInvoker } from "../../../lib/core/invokers/proc-invoker.js";
import { double } from "../../support/double.js";
import { withoutSourceLocation } from "../../support/without-source-location.js";
import "../../test-helper.js";

describe("ProcInvoker", () => {
  function invoker(target: unknown, args: unknown[] = [], record: object = double()): any {
    return new ProcInvoker(target, record, args);
  }

  describe("#may_invoke?", () => {
    describe("when subject is a Proc", () => {
      it('then returns "true"', () => {
        expect(invoker(() => {}).mayInvoke()).toBe(true);
      });
    });

    describe("when subject is not a Proc", () => {
      it('then returns "false"', () => {
        expect(invoker(null).mayInvoke()).toBe(false);
      });
    });
  });

  describe("#log_failure", () => {
    describe("when subject respond to #source_location", () => {
      it('then adds "source_location" to a failures buffer', () => {
        const target = () => {};
        const subject = invoker(target);
        subject.logFailure();

        expect(subject.failures).toEqual([rbProcLocation(target)!.join("#")]);
      });
    });

    describe("when subject does not respond to #source_location", () => {
      withoutSourceLocation();

      it("then adds the subject to a failures buffer", () => {
        const target = () => {};
        const subject = invoker(target);
        subject.logFailure();

        expect(subject.failures).toEqual([target]);
      });
    });
  });

  describe("#invoke_subject", () => {
    describe("when passing no arguments", () => {
      it("then correctly uses passed arguments", () => {
        const subject = invoker(() => {}, [1, 2, 3]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing variable number arguments", () => {
      it("then correctly uses passed arguments", () => {
        const subject = invoker(
          (_r: any, _a: any, _b: any, ..._c: any[]) => {},
          [1, 2, 3, 4, 5, 6],
        );
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing one or more arguments", () => {
      it("then correctly uses passed arguments", () => {
        const subject = invoker((_r: any, _a: any, _b: any, _c: any) => {}, [1, 2, 3, 4, 5, 6]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        const subject = invoker(
          (_r: any, _a: any, { key: _key = null }: any = {}) => {},
          [1, { key: 2 }],
        );
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing optional keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        const subject = invoker(
          (_r: any, _a: any, { key: _key = null, foo: _foo }: any) => {},
          [1, { foo: 1 }],
        );
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing required keyword arguments like the failing test", () => {
      it("should pass the keyword arguments correctly", () => {
        const record = double();
        const target = (r: any, { reason, ..._rest }: any) => {
          r.reason = reason;
        };
        invoker(target, [{ reason: "test_reason" }], record).invokeSubject();
        expect(record.reason).toBe("test_reason");
      });
    });

    describe("when passing empty optional keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        const subject = invoker((_r: any, _a: any, { key: _key = null }: any = {}) => {}, [1]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when using splat args like existing tests", () => {
      it("should pass all arguments to splat parameter", () => {
        const receivedArgs: unknown[] = [];
        const target = (_record: any, ...args: unknown[]) => receivedArgs.push(...args);
        invoker(target, ["blue", "jeans"]).invokeSubject();
        expect(receivedArgs).toEqual(["blue", "jeans"]);
      });
    });
  });
});
