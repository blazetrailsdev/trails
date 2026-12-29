/* eslint-disable @typescript-eslint/no-explicit-any */
import { Method, rbObjMethod } from "@blazetrails/ruby-compat/method";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClassInvoker } from "../../../lib/core/invokers/class-invoker.js";
import { double } from "../../support/double.js";
import "../../support/receive.js";
import { withoutSourceLocation } from "../../support/without-source-location.js";
import "../../test-helper.js";

describe("ClassInvoker", () => {
  let target: any;
  let record: any;
  let args: unknown[];
  let subject: any;

  beforeEach(() => {
    target = class {
      call() {}
    };
    record = double();
    args = [];
    subject = new ClassInvoker(target, record, args);
  });

  afterEach(() => {
    subject = null;
  });

  describe("#may_invoke?", () => {
    describe("when subject is a Class and responds to #call", () => {
      it('then returns "true"', () => {
        expect(subject.mayInvoke()).toBe(true);
      });
    });

    describe("when subject is not a class or not respond to #call", () => {
      it('then returns "false"', () => {
        subject = new ClassInvoker(class {}, record, args);
        expect(subject.mayInvoke()).toBe(false);
      });
    });
  });

  describe("#log_failure", () => {
    describe("when subject respond to #source_location", () => {
      it('then adds "source_location" to a failures buffer', () => {
        subject.logFailure();

        expect(subject.failures).toEqual([
          rbObjMethod(new target(), "call").sourceLocation()!.join("#"),
        ]);
      });
    });

    describe("when subject does not respond to #source_location", () => {
      withoutSourceLocation();

      it("then adds the subject to a failures buffer", () => {
        subject.logFailure();

        expect(subject.failures[0]).toBeInstanceOf(Method);
      });

      describe("when a failure occurs", () => {
        it("only instantiates subject class one time", () => {
          class Target {
            static instantiated(..._args: any[]): void {}
            constructor(r: any, ...a: any[]) {
              Target.instantiated(r, ...a);
            }
            call() {}
          }
          subject = new ClassInvoker(Target, record, args);
          expect(Target).toReceive("instantiated", { with: [record, ...args] });

          expect(() => subject.invoke()).not.toThrow();
        });
      });
    });
  });

  describe("#invoke_subject", () => {
    describe("when passing no arguments", () => {
      it("then correctly uses passed arguments", () => {
        subject = new ClassInvoker(target, record, [1, 2, 3]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing single argument", () => {
      it("then correctly uses passed arguments", () => {
        target = class {
          constructor(_a: any) {}
          call() {}
        };
        subject = new ClassInvoker(target, record, [1, 2, 3, 4, 5, 6]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing variable number arguments", () => {
      it("then correctly uses passed arguments", () => {
        target = class {
          constructor(_a: any, _b: any, ..._c: any[]) {}
          call() {}
        };
        subject = new ClassInvoker(target, record, [1, 2, 3, 4, 5, 6]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing one or more arguments", () => {
      it("then correctly uses passed arguments", () => {
        target = class {
          constructor(_a: any, _b: any, _c: any) {}
          call() {}
        };
        subject = new ClassInvoker(target, record, [1, 2, 3, 4, 5, 6]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        target = class Target {
          static instantiated(..._args: any[]): void {}
          constructor(record: any, a: any, { key = null }: any = {}) {
            Target.instantiated(record, a, key);
          }
          call() {}
        };
        subject = new ClassInvoker(target, record, [1, { key: 2 }]);
        expect(target).toReceive("instantiated", { with: [record, 1, 2] });
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing optional keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        target = class {
          constructor(_record: any, _a: any, { key: _key = null, foo: _foo }: any) {}
          call() {}
        };
        subject = new ClassInvoker(target, record, [1, { foo: 1 }]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });

    describe("when passing empty optional keyword arguments", () => {
      it("then correctly uses passed keyword arguments", () => {
        target = class {
          constructor(_record: any, _a: any, { key: _key = null }: any = {}) {}
          call() {}
        };
        subject = new ClassInvoker(target, record, [1]);
        expect(() => subject.invokeSubject()).not.toThrow();
      });
    });
  });
});
