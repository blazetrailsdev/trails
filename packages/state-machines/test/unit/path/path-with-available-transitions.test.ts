import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Path } from "@blazetrails/state-machines/path";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithAvailableTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let path: any;
  let igniteTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling", "first_gear");
    machine.event("ignite");
    machine.event("shift_up", (event: any) => event.transition({ idling: "first_gear" }));
    machine.event("park", (event: any) => event.transition({ idling: "parked" }));
    object = new klass();
    object.state = "parked";
    path = new Path(object, machine);
    path.push((igniteTransition = new Transition(object, machine, "ignite", "parked", "idling")));
  });

  it("should not be complete", async () => {
    expect(await path.isComplete()).toBeFalsy();
  });

  it("should walk each available transition", async () => {
    const paths: any = [];
    await path.walk((localPath: any) => paths.push(localPath));
    expect(paths).toEqualRuby([
      [igniteTransition, new Transition(object, machine, "shift_up", "idling", "first_gear")],
      [igniteTransition, new Transition(object, machine, "park", "idling", "parked")],
    ]);
  });

  it("should yield path instances when walking", async () => {
    await path.walk((localPath: any) => {
      expect(localPath).toBeInstanceOf(Path);
    });
  });

  it("should not modify current path after walking", async () => {
    await path.walk(() => {});
    expect(path).toEqualRuby([igniteTransition]);
  });

  it("should not modify object after walking", async () => {
    await path.walk(() => {});
    expect(object.state).toEqual("parked");
  });
});
