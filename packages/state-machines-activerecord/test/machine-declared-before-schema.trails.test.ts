import { MacroMethods } from "@blazetrails/state-machines";
import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { createTable, useModels } from "./test-helper.js";

useModels();

describe("a machine declared before the schema loads", () => {
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
  });

  afterEach(() => restoreStderr());

  async function declare(type: string, default_: unknown, block?: (machine: any) => void) {
    await createTable("foo_declared_first", (t) => t[type]("state", { default: default_ }));
    class Foo extends Base {
      static override tableName = "foo_declared_first";

      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("state", { initial: "parked" }, block);
      }
    }
    expect(stderrIO.string()).toEqual("");
    await Foo.resetColumnInformation();
    await Foo.loadSchema();
    return Foo;
  }

  const warnings = () => stderrIO.string().match(/have defined a different default/g)?.length ?? 0;

  it("warns once about a different default when the schema loads", async () => {
    const klass = await declare("string", "idling");
    expect(warnings()).toEqual(1);

    await klass.resetColumnInformation();
    await klass.loadSchema();
    expect(warnings()).toEqual(1);
  });

  it("warns about a different integer default", async () => {
    await declare("integer", 1, (machine) => machine.state("parked", "idling"));
    expect(warnings()).toEqual(1);
  });

  it.each([
    ["string", false],
    ["integer", true],
  ])("knows whether a %s column has the integer type", async (type, registered) => {
    const klass: any = await declare(type, null);
    expect(klass.stateMachine("state").isIntegerTypeRegistered()).toBe(registered);
  });

  it("says nothing about the same default", async () => {
    await declare("string", "parked");
    expect(warnings()).toEqual(0);
  });
});
