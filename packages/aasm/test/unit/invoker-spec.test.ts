/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { Invoker } from "../../lib/core/invoker.js";
import { ClassInvoker } from "../../lib/core/invokers/class-invoker.js";
import { LiteralInvoker } from "../../lib/core/invokers/literal-invoker.js";
import { ProcInvoker } from "../../lib/core/invokers/proc-invoker.js";
import { double } from "../support/double.js";
import "../support/receive.js";
import "../test-helper.js";

describe("Invoker", () => {
  let subject: any;

  function invoker(target: unknown, record: object = double()): any {
    return new Invoker(target, record, []);
  }

  describe("#with_options", () => {
    describe("when passing array as a subject", () => {
      describe('and "guard" option is set to true', () => {
        describe("and all the subjects are truthy", () => {
          it('then returns "true" while invoking', () => {
            subject = invoker([() => true, () => true]).withOptions({ guard: true });
            expect(subject.invoke()).toBe(true);
          });
        });

        describe("and any subject is falsely", () => {
          it('then returns "false" while invoking', () => {
            subject = invoker([() => false, () => true]).withOptions({ guard: true });
            expect(subject.invoke()).toBe(false);
          });
        });
      });

      describe('and "unless" option is set to true', () => {
        describe("and all the subjects are falsely", () => {
          it('then returns "true" while invoking', () => {
            subject = invoker([() => false, () => false]).withOptions({ unless: true });
            expect(subject.invoke()).toBe(true);
          });
        });

        describe("and any subject is truthy", () => {
          it('then returns "false" while invoking', () => {
            subject = invoker([() => false, () => true]).withOptions({ unless: true });
            expect(subject.invoke()).toBe(false);
          });
        });
      });
    });
  });

  describe("#with_failures", () => {
    it("then sets failures buffer for concrete invokers", () => {
      expect(ProcInvoker.prototype).toReceive("withFailures", { callOriginal: true });

      invoker(() => {}).invoke();
    });
  });

  describe("#with_default_return_value", () => {
    describe('when return value is "true"', () => {
      beforeEach(() => {
        subject = invoker(null).withDefaultReturnValue(true);
      });

      it('then returns "true" when was not picked up by any invoker', () => {
        expect(subject.invoke()).toBe(true);
      });
    });

    describe('when return value is "false"', () => {
      beforeEach(() => {
        subject = invoker(null).withDefaultReturnValue(false);
      });

      it('then returns "false" when was not picked up by any invoker', () => {
        expect(subject.invoke()).toBe(false);
      });
    });
  });

  describe("#invoke", () => {
    describe("when subject is a proc", () => {
      it("then calls proc invoker", () => {
        expect(ProcInvoker.prototype).toReceive("invoke", { callOriginal: true });

        const record = double({ called: null });
        expect(record).toReceive("called");

        invoker((r: any) => r.called(), record).invoke();
      });
    });

    describe("when subject is a class", () => {
      it("then calls proc invoker", () => {
        class Target {
          call() {}
        }
        expect(ClassInvoker.prototype).toReceive("invoke", { callOriginal: true });

        expect(Target.prototype).toReceive("call");

        invoker(Target).invoke();
      });
    });

    describe("when subject is a literal", () => {
      it("then calls literal invoker", () => {
        const record = double({ invokeMe: null });
        expect(LiteralInvoker.prototype).toReceive("invoke", { callOriginal: true });

        expect(record).toReceive("invokeMe");

        invoker("invokeMe", record).invoke();
      });
    });

    describe("when subject is an array of procs", () => {
      it("then calls each proc", () => {
        const record = double({ called: null });
        expect(record).toReceive("called", { times: 2 });

        invoker([(r: any) => r.called(), (r: any) => r.called()], record).invoke();
      });
    });

    describe("when subject is an array of classes", () => {
      it("then calls each class", () => {
        class Subject1 {
          call() {}
        }
        class Subject2 {
          call() {}
        }
        expect(Subject1.prototype).toReceive("call");

        expect(Subject2.prototype).toReceive("call");

        invoker([Subject1, Subject2]).invoke();
      });
    });

    describe("when subject is an array of literals", () => {
      it("then calls each class", () => {
        const record = double({ methodOne: null, methodTwo: null });
        expect(record).toReceive("methodOne");

        expect(record).toReceive("methodTwo");

        invoker(["methodOne", "methodTwo"], record).invoke();
      });
    });

    describe("when subject is not supported", () => {
      it("then just returns default value", () => {
        expect(invoker(null).invoke()).toBe(Invoker.DEFAULT_RETURN_VALUE);
      });
    });
  });
});
