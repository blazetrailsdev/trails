import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithDynamicHumanNameTest", () => {
  let klass: any;
  let machine: any;
  let event: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.events.append(
      (event = new Event(machine, "ignite", {
        // @ts-expect-error invalid on purpose
        humanName: (_event: any, object: any) => ["start", object],
      })),
    );
  });

  it("should use custom human name", () => {
    const [humanName, localKlass]: any = event.humanName();
    expect(humanName).toEqual("start");
    expect(localKlass).toEqualRuby(klass);
  });

  it("should allow custom class to be passed through", () => {
    const [humanName, klass]: any = event.humanName(1);
    expect(humanName).toEqual("start");
    expect(klass).toEqual(1);
  });

  it("should not cache value", () => {
    expect(event.humanName()).not.toBe(event.humanName());
  });
});
