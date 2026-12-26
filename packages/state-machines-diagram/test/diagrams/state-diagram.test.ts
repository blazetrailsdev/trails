import { beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { StateDiagram } from "@blazetrails/state-machines-diagram";
import { assertError, assertRoundTrip } from "./test-helper.js";

describe("StateDiagramTest", () => {
  let diagram: StateDiagram;

  beforeEach(() => {
    diagram = new StateDiagram({ title: "Door" });
    diagram.addState({ id: "open", label: "Open" });
    diagram.addState({ id: "closed" });
  });

  it("transitions", () => {
    const transition = diagram.addTransition({
      sourceStateId: "open",
      targetStateId: "closed",
      label: "close",
      guard: "unlocked",
      action: "beep",
    });

    expect(transition.guard).toBe("unlocked");
    expect(diagram.transitions).toEqual([transition]);
  });

  it("transitions need both states", () => {
    assertError(ArgumentError, /no state "ajar"/, () =>
      diagram.addTransition({ sourceStateId: "open", targetStateId: "ajar" }),
    );
  });

  it("terminal pseudo state", () => {
    diagram.addTransition({ sourceStateId: "*", targetStateId: "open" });
    diagram.addTransition({ sourceStateId: "closed", targetStateId: "*" });

    expect(diagram.transitions.length).toBe(2);
    assertError(ArgumentError, /terminal pseudo-state/, () => diagram.addState({ id: "*" }));
  });

  it("duplicate states are rejected", () => {
    assertError(ArgumentError, /State "open" already exists/, () =>
      diagram.addState({ id: "open" }),
    );
  });

  it("round trip", () => {
    diagram.addTransition({ sourceStateId: "*", targetStateId: "open" });
    diagram.addTransition({ sourceStateId: "open", targetStateId: "closed", label: "close" });

    expect(assertRoundTrip(diagram).title).toBe("Door");
  });
});
