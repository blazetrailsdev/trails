import type { AASMClassMethods, AASMMethods, InstanceBase } from "@blazetrails/aasm";
import { describe, expectTypeOf, it } from "vitest";

type Shape = { state: "sleeping" | "running"; event: "run"; namespace: "print" };
declare const job: AASMMethods<Shape>;
declare const Job: AASMClassMethods<Shape, string[]>;

describe("AASMMethods", () => {
  it("types what the machine defines", () => {
    expectTypeOf(job.runPrint()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(job.runPrintBang()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(job.mayRunPrint()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(job.isPrintRunning()).toEqualTypeOf<boolean>();
    expectTypeOf(job.aasm()).toEqualTypeOf<InstanceBase>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'crash_print'
    job.crashPrint();
  });

  it("refuses an unawaited question", () => {
    // @ts-expect-error a promise is always truthy
    if (job.mayRunPrint()) return;
  });

  it("types the constants and scopes of the class", () => {
    expectTypeOf(Job.STATE_PRINT_RUNNING).toEqualTypeOf<"running">();
    expectTypeOf(Job.printRunning).toEqualTypeOf<() => string[]>();
  });
});
