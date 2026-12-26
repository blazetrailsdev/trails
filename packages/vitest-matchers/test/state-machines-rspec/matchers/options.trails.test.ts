import { describe, expect, it } from "vitest";
import { MacroMethods } from "../../../../state-machines/lib/state-machines.js";
import { extend } from "@blazetrails/ruby-compat/include";
import {
  HandleTransitionFromMatcher,
  HaveStateMatcher,
} from "@blazetrails/vitest-matchers/state-machines-rspec";

function newSubject(): object {
  class Subject {
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine("state", (machine: any) => machine.state("mathy", "polynomial"));
    }
  }
  return new Subject();
}

describe("the options of a state machine matcher", () => {
  it("read a false value as not given", () => {
    const matcher = new HaveStateMatcher(["mathy", "polynomial", { value: false }]);
    expect(matcher.matches(newSubject())).toBe(true);
    expect(matcher.description()).toEqual("have :mathy, :polynomial");
  });

  it("describe an omitted state and event as nil", () => {
    expect(new HandleTransitionFromMatcher("mathy").description()).toEqual(
      "transition state to : from :mathy on event :",
    );
  });
});
