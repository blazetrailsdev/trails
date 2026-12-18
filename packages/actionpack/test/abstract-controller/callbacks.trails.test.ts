import { describe, expect, expectTypeOf, it } from "vitest";
import { Concern, extend, include, type Included } from "@blazetrails/activesupport";
import { Base } from "../../lib/abstract-controller/base.js";
import { Callbacks } from "../../lib/abstract-controller/callbacks.js";
import { API } from "../../lib/action-controller/api.js";

class Answering extends Base {
  index(): string {
    return "answered";
  }
}
include(Answering, Callbacks);

describe("Callbacks#process_action", () => {
  it("answers the action's value through run_callbacks", async () => {
    expect(await new Answering().process("index")).toBe("answered");
  });
});

describe("Concern#included", () => {
  it("types a before_action block with the includer's concern methods", () => {
    const Answered = {
      requireAnswer(): void {},
    };
    type Host = API & Included<typeof Answered>;
    extend(Answered, Concern).included(
      null,
      function (this: typeof API & (abstract new (...args: never) => Host)) {
        this.beforeAction((controller) => {
          expectTypeOf(controller).toEqualTypeOf<Host>();
          controller.requireAnswer();
        });
      },
    );
    class Concerned extends API {}
    include(Concerned, Answered);
    expect(Reflect.get(Concerned.prototype, "requireAnswer")).toBe(Answered.requireAnswer);
  });
});

describe("Callbacks::ClassMethods#internal_methods", () => {
  it("appends DEFAULT_INTERNAL_METHODS to Base's internal methods", () => {
    const internal = (Answering as unknown as { internalMethods(): string[] }).internalMethods();
    expect(internal).toContain("_runProcessActionCallbacks");
    expect(internal).toContain("processAction");
    expect(internal).not.toContain("index");
    expect(Answering.actionMethods().has("_runProcessActionCallbacks")).toBe(false);
  });
});
