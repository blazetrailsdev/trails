import { beforeEach, describe, expect, it } from "vitest";
import { rbObjIvarGet } from "@blazetrails/ruby-compat/object";
import { AllMatcher } from "@blazetrails/state-machines/matcher";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithNestedAttributeEventTest", () => {
  let model: any;
  let events: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel("vehicle", async (klass: any) => {
      await addColumn(klass, "location_state", "string");
    });
    const otherEvents: any = (events = []);
    model.stateMachine({ initial: "parked" }, (m: any) => {
      m.state("parked", "driving");
      m.event("start", (event: any) => {
        event.transition(new Map<any, any>([[AllMatcher.instance(), "driving"]]));
      });
      m.event("park", (event: any) => {
        event.transition(new Map<any, any>([[AllMatcher.instance(), "parked"]]));
      });
      m.beforeTransition(
        new Map<any, any>([[AllMatcher.instance(), "parked"]]),
        (vehicle: any, transition: any) => {
          otherEvents.push(["before_state", transition]);
          return (vehicle.locationStateEvent = "garage");
        },
      );
      m.afterTransition(
        new Map<any, any>([[AllMatcher.instance(), AllMatcher.instance()]]),
        (_vehicle: any, transition: any) => otherEvents.push(["after_state", transition]),
      );
    });
    model.stateMachine("location_state", { initial: "garaged" }, (m: any) => {
      m.state("garaged", "outside");
      m.event("garage", (event: any) => {
        event.transition(new Map<any, any>([[AllMatcher.instance(), "garaged"]]));
      });
      m.event("drive", (event: any) => {
        event.transition(new Map<any, any>([[AllMatcher.instance(), "outside"]]));
      });
      m.beforeTransition(
        new Map<any, any>([[AllMatcher.instance(), AllMatcher.instance()]]),
        (_vehicle: any, transition: any) => otherEvents.push(["before_location", transition]),
      );
      m.afterTransition(
        new Map<any, any>([[AllMatcher.instance(), AllMatcher.instance()]]),
        (_vehicle: any, transition: any) => otherEvents.push(["after_location", transition]),
      );
    });
    record = await model.createBang();
    await record.driveBang();
    await record.startBang();
    events.length = 0;
  });

  it("should run nested after transition within same save", async () => {
    await record.parkBang();
    expect(events.map((x: any) => x[0])).toEqual([
      "before_state",
      "before_location",
      "after_state",
      "after_location",
    ]);
  });

  it("should pass same transition object to nested before and after", async () => {
    await record.parkBang();
    const beforeLocation: any = events.find(([name]: any) => name === "before_location");
    const afterLocation: any = events.find(([name]: any) => name === "after_location");
    expect(afterLocation[1]).toBe(beforeLocation[1]);
    expect(afterLocation[1].fromName).toEqual("outside");
    expect(afterLocation[1].toName).toEqual("garaged");
  });

  it("should not replay stale transition on subsequent save", async () => {
    await record.parkBang();
    events.length = 0;
    await record.parkBang();
    expect(events.map((x: any) => x[0])).toEqual([
      "before_state",
      "before_location",
      "after_state",
      "after_location",
    ]);
    const locationTransitions: any = events
      .filter(([name]: any) => name.endsWith("location"))
      .map((x: any) => x.at(-1));
    for (const transition of locationTransitions) {
      expect(transition.fromName).toEqual("garaged");
      expect(transition.toName).toEqual("garaged");
    }
  });

  it("should persist both states", async () => {
    await record.parkBang();
    await record.reload();
    expect(record.state).toEqual("parked");
    expect(record.location_state).toEqual("garaged");
  });

  it("should clear stored transition references after save", async () => {
    await record.parkBang();
    expect(record.locationStateEventTransition).toBeNull();
    expect(rbObjIvarGet(record, "@_state_machine_event_transitions")).toBeNull();
  });
});
