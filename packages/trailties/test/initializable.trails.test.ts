import { describe, expect, test } from "vitest";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { TSort } from "@blazetrails/ruby-compat/tsort";
import { Initializable, type Collection, type InitializableClass } from "../lib/initializable.js";

type InitializableInstance = Included<typeof Initializable> & { readonly initializers: Collection };

describe("Initializable#run_initializers with a cycle", () => {
  test("runs the initializers sorted before the cycle, then raises TSort::Cyclic", async () => {
    const ran: string[] = [];
    class Cycle {
      declare static initializer: InitializableClass["initializer"];
      static {
        include(this, Initializable);
        Cycle.initializer("first", async () => {
          await Promise.resolve();
          ran.push("first");
        });
        Cycle.initializer("b", { after: "c" }, () => void ran.push("b"));
        Cycle.initializer("c", { after: "b" }, () => void ran.push("c"));
      }
    }
    const cycle = new Cycle() as unknown as InitializableInstance;
    await expect(cycle.runInitializers()).rejects.toBeInstanceOf(TSort.Cyclic);
    expect(ran).toEqual(["first"]);
  });

  test("an earlier initializer's error wins over TSort::Cyclic", async () => {
    class Failing {
      declare static initializer: InitializableClass["initializer"];
      static {
        include(this, Initializable);
        Failing.initializer("first", async () => {
          await Promise.resolve();
          throw new Error("boom");
        });
        Failing.initializer("b", { after: "c" }, () => undefined);
        Failing.initializer("c", { after: "b" }, () => undefined);
      }
    }
    const failing = new Failing() as unknown as InitializableInstance;
    await expect(failing.runInitializers()).rejects.toThrow("boom");
  });
});
