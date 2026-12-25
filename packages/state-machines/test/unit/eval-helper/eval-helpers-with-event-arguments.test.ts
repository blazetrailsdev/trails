import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

describe("EvalHelpersWithEventArgumentsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {
      get value() {
        return "test";
      },
      isValid() {
        return true;
      },
    };
  });

  it("single parameter proc only receives object", () => {
    const proc: any = (obj: any) => obj.isValid();
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc, ["arg1", "arg2"])).toBeTruthy();
  });

  it("splat parameter proc receives object and event args", () => {
    let resultArgs: any = null;
    const proc: any = (obj: any, ...args: any[]) => {
      resultArgs = args;
      return obj.isValid();
    };
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc, ["arg1", "arg2"])).toBeTruthy();
    expect(resultArgs).toEqual(["arg1", "arg2"]);
  });

  it("explicit multiple parameter proc receives object and event args", () => {
    let resultObj: any = null;
    let resultArg1: any = null;
    let resultArg2: any = null;
    const proc: any = (obj: any, arg1: any, arg2: any) => {
      resultObj = obj;
      resultArg1 = arg1;
      resultArg2 = arg2;
      return true;
    };
    expect(
      EvalHelpers.evaluateMethodWithEventArgs(object, proc, ["first", "second", "third"]),
    ).toBeTruthy();
    expect(resultObj).toEqualRuby(object);
    expect(resultArg1).toEqual("first");
    expect(resultArg2).toEqual("second");
  });

  it("zero parameter proc receives no arguments", () => {
    let called: any = false;
    const proc: any = () => {
      called = true;
      return true;
    };
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc, ["arg1", "arg2"])).toBeTruthy();
    expect(called).toBeTruthy();
  });

  it("symbol method ignores event args", () => {
    expect(
      EvalHelpers.evaluateMethodWithEventArgs(object, "isValid", ["any", "args"]),
    ).toBeTruthy();
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("string method ignores event args", () => {});

  it("method object with single arity", () => {
    const method: any = rbObjMethod(object, "isValid");
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, method, ["arg1", "arg2"])).toBeTruthy();
  });

  it("method object with multiple arity", () => {
    object.checkArgs = function (this: any, obj: any, arg1: any, arg2: any) {
      return obj === this && arg1 === "first" && arg2 === "second";
    };
    const method: any = rbObjMethod(object, "checkArgs");
    expect(
      EvalHelpers.evaluateMethodWithEventArgs(object, method, ["first", "second"]),
    ).toBeTruthy();
  });

  it("proc arity detection", () => {
    const proc0: any = () => true;
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc0, ["ignored"])).toBeTruthy();
    const proc1: any = (obj: any) => obj.isValid();
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc1, ["ignored"])).toBeTruthy();
    const proc2: any = (obj: any, arg: any) => obj.isValid() && arg === "test";
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc2, ["test"])).toBeTruthy();
    const procSplat: any = (obj: any, ...args: any[]) => obj.isValid() && args.includes("test");
    expect(
      EvalHelpers.evaluateMethodWithEventArgs(object, procSplat, ["test", "other"]),
    ).toBeTruthy();
  });

  it("backward compatibility with no event args", () => {
    const proc: any = (obj: any, ...args: any[]) => obj.isValid() && args.length === 0;
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc)).toBeTruthy();
    expect(EvalHelpers.evaluateMethodWithEventArgs(object, proc, [])).toBeTruthy();
  });

  it("fallback to standard evaluate method", () => {
    const customObject: any = {};
    expect(() => {
      EvalHelpers.evaluateMethodWithEventArgs(object, customObject, ["any"]);
    }).toThrow(ArgumentError);
  });
});
