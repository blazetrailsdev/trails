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
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
    interface Concerned extends Included<typeof Answered> {}
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class Concerned extends API {}
    include(Concerned, Answered);
    expect(new Concerned().requireAnswer).toBe(Answered.requireAnswer);
  });
});
