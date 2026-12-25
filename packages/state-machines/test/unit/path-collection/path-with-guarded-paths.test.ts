import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { PathCollection } from "@blazetrails/state-machines/path-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("PathWithGuardedPathsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling", "first_gear");
    machine.event("ignite", (event: any) =>
      event.transition({ parked: "idling" }, { if: () => false }),
    );
    object = new klass();
    object.state = "parked";
  });

  it("should not enumerate paths if guard enabled", async () => {
    expect(await PathCollection.new(object, machine)).toHaveLength(0);
  });

  it("should enumerate paths if guard disabled", async () => {
    const paths: any = await PathCollection.new(object, machine, { guard: false });
    expect(paths).toEqualRuby([[new Transition(object, machine, "ignite", "parked", "idling")]]);
  });
});
