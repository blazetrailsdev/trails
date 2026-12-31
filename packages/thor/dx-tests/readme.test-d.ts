import { Thor } from "@blazetrails/thor";
import type { Option } from "@blazetrails/thor/parser/option";
import { describe, expectTypeOf, it } from "vitest";

class App extends Thor {
  static {
    this.map({ "-L": "list" });
    this.classOption("verbose", { type: "boolean" });
    this.desc("install APP_NAME", "install one of the available apps");
    expectTypeOf(
      this.methodOption("force", { type: "boolean", aliases: "-f" }),
    ).toEqualTypeOf<Option>();
    this.methodAdded("install");
  }

  static isExitOnFailure(): boolean {
    return true;
  }

  install(name: string): void {
    if (this.options.isForce) this.say(`forcing ${name}`, ":red");
    expectTypeOf(this.options.force).toEqualTypeOf<unknown>();
    expectTypeOf(this.options.isForce).toEqualTypeOf<boolean>();
  }
}

class Counter extends Thor.Group {
  static {
    this.desc("Counts to a number");
    this.argument("number", { type: "numeric" });
    this.classOption("verbose", { type: "boolean" });
    this.methodAdded("count");
  }

  count(): void {
    expectTypeOf(this.options.isVerbose).toEqualTypeOf<boolean>();
    this.say("counted");
  }
}

class Quiet extends Thor.Group {
  error(_message: string): void {}

  _sharedConfiguration(): Record<string, unknown> {
    return { ...super._sharedConfiguration(), quiet: true };
  }
}

describe("Thor", () => {
  it("declares commands and their options in the class body", () => {
    expectTypeOf(App.start(["install", "rails"])).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(App.classOption("quiet", { type: "boolean" })).toEqualTypeOf<Option>();
    expectTypeOf(App.map()).toEqualTypeOf<Record<string, string>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 2..3)
    App.desc();
  });
});

describe("Thor.Group", () => {
  it("has the class macros of a command class", () => {
    expectTypeOf(Counter.start(["3"])).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(Counter.desc()).toEqualTypeOf<string | null | Promise<string | null>>();
    // @ts-expect-error method_option is a macro of Thor, not of Thor::Group
    Counter.methodOption("force");
  });

  it("lets a subclass define a method of Shell or Invocation", () => {
    expectTypeOf<Quiet["error"]>().returns.toBeVoid();
  });
});
