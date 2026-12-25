import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";

describe("TransitionFiberDeadlockTest", () => {
  let klass: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      declare state: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("state", { initial: "waiting" }, (machine: any) => {
          machine.event("proceed", (event: any) => event.transition({ waiting: "processing" }));
          machine.aroundTransition(async (_object: any, _transition: any, block: any) => {
            const nestedFiber: any = new Fiber(async () => {
              Fiber.set("test_marker", "nested_value");
              await Fiber.yield("nested_started");
              return Fiber.set("test_marker", "nested_finished");
            });
            await nestedFiber.resume();
            await block();
            if (nestedFiber.isAlive()) {
              return await nestedFiber.resume();
            }
          });
        });
      }
      constructor() {
        this.state = "waiting";
      }
    };
  });

  it("should not cause deadlock with nested fibers", async () => {
    const object: any = new klass();
    try {
      await object.proceed();
      expect(object.state).toEqual("processing");
    } catch (error) {
      if (!(error instanceof ThreadError)) throw error;
      const e: any = error;
      // eslint-disable-next-line vitest/no-conditional-expect
      expect.unreachable(`Deadlock occurred: ${e.message}`);
    }
  });

  it("multiple transitions in fibers", async () => {
    const object1: any = new klass();
    const object2: any = new klass();
    const results: any = [];
    const fiber1: any = new Fiber(async () => {
      await object1.proceed();
      return results.push(object1.state);
    });
    const fiber2: any = new Fiber(async () => {
      await object2.proceed();
      return results.push(object2.state);
    });
    await fiber1.resume();
    await fiber2.resume();
    expect(results).toEqual(["processing", "processing"]);
  });
});
