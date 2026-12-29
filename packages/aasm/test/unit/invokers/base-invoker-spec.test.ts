/* eslint-disable @typescript-eslint/no-explicit-any */
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { beforeEach, describe, expect, it } from "vitest";
import { BaseInvoker } from "../../../lib/core/invokers/base-invoker.js";
import { double } from "../../support/double.js";
import "../../support/receive.js";
import "../../test-helper.js";

describe("BaseInvoker", () => {
  let subject: any;

  beforeEach(() => {
    subject = new BaseInvoker(double(), double(), []);
  });

  describe("#may_invoke?", () => {
    it("then raises NoMethodError", () => {
      expect(() => subject.mayInvoke()).toThrow(NoMethodError);
    });
  });

  describe("#log_failure", () => {
    it("then raises NoMethodError", () => {
      expect(() => subject.logFailure()).toThrow(NoMethodError);
    });
  });

  describe("#invoke_subject", () => {
    it("then raises NoMethodError", () => {
      expect(() => subject.logFailure()).toThrow(NoMethodError);
    });
  });

  describe("#with_failures", () => {
    it("then sets failures buffer", () => {
      const buffer = [1, 2, 3];
      subject.withFailures(buffer);

      expect(subject.failures).toEqual(buffer);
    });
  });

  describe("#invoke", () => {
    describe('when #may_invoke? respond with "false"', () => {
      beforeEach(() => {
        subject.mayInvoke = () => false;
      });

      it('then returns "nil"', () => {
        expect(subject.invoke()).toBe(null);
      });
    });

    describe('when #invoke_subject respond with "false"', () => {
      beforeEach(() => {
        subject.mayInvoke = () => true;
        subject.invokeSubject = () => false;
      });

      it("then calls #log_failure", () => {
        expect(subject).toReceive("logFailure");

        subject.invoke();
      });
    });

    describe("when #invoke_subject succeed", () => {
      beforeEach(() => {
        subject.mayInvoke = () => true;
        subject.invokeSubject = () => true;
      });

      it("then returns result", () => {
        Object.defineProperty(subject, "result", {
          get: () => subject.readResult(),
          set: () => {},
        });
        expect(subject).toReceive("readResult");

        subject.invoke();
      });
    });
  });
});
