import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../support/new-class.js";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Event } from "@blazetrails/state-machines/event";
import { Branch } from "@blazetrails/state-machines/branch";
import { State } from "@blazetrails/state-machines/state";

describe("STDIORendererTest", () => {
  it("draw machine", () => {
    const machine: any = new Machine(newClass(), (machine: any) => {
      machine.state("parked");
      machine.state("idling");
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    });
    const io: any = new StringIO();
    machine.draw({ io: io });
    expect(io.string()).toContain("Class: ");
    expect(io.string()).toContain("States:");
    expect(io.string()).toContain("parked");
    expect(io.string()).toContain("idling");
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("ignite");
    expect(io.string()).toContain("parked => idling");
  });

  it("draw machine with no events", () => {
    const machine: any = new Machine(newClass(), (machine: any) => machine.state("parked"));
    const io: any = new StringIO();
    machine.draw({ io: io });
    expect(io.string()).toContain("Class: ");
    expect(io.string()).toContain("States:");
    expect(io.string()).toContain("parked");
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("None");
  });

  it("draw machine with custom io", () => {
    const machine: any = new Machine(newClass(), (machine: any) => machine.state("parked"));
    const io: any = new StringIO();
    machine.draw({ io: io });
    expect(io.string()).toContain("Class: ");
    expect(io.string()).toContain("States:");
    expect(io.string()).toContain("parked");
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("None");
  });

  it("draw class", () => {
    const machine: any = new Machine(newClass(), () => {});
    const io: any = new StringIO();
    machine.renderer.drawClass({ machine: machine, io: io });
    expect(io.string()).toContain("Class: ");
  });

  it("draw states", () => {
    const machine: any = new Machine(newClass(), (machine: any) => {
      machine.state("parked");
      machine.state("idling");
    });
    const io: any = new StringIO();
    machine.renderer.drawStates({ machine: machine, io: io });
    expect(io.string()).toContain("States:");
    expect(io.string()).toContain("parked");
    expect(io.string()).toContain("idling");
  });

  it("draw event", () => {
    const machine: any = new Machine(newClass(), () => {});
    const event: any = new Event(machine, "ignite");
    const graph: any = {};
    const io: any = new StringIO();
    machine.renderer.drawEvent(event, graph, { options: {}, io: io });
    expect(io.string()).toContain("Event: ignite");
  });

  it("draw branch", () => {
    const machine: any = new Machine(newClass(), () => {});
    const branch: any = new Branch();
    const graph: any = {};
    const event: any = new Event(machine, "ignite");
    const io: any = new StringIO();
    machine.renderer.drawBranch(branch, graph, event, [], io);
    expect(io.string()).toContain("Branch: ");
  });

  it("draw state", () => {
    const machine: any = new Machine(newClass(), () => {});
    const state: any = new State(machine, "parked");
    const graph: any = {};
    const io: any = new StringIO();
    machine.renderer.drawState(state, graph, { options: {}, io: io });
    expect(io.string()).toContain("State: parked");
  });

  it("draw through event state and branch", () => {
    const machine: any = new Machine(newClass(), (machine: any) =>
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
    );
    const event: any = machine.events.get("ignite");
    const io: any = new StringIO();
    event.draw({}, {}, io);
    machine.states.get("parked").draw({}, {}, io);
    event.branches[0].draw({}, event, [], io);
    expect(io.string()).toMatch(/Event: ignite\n.*State: parked\n.*Branch: /);
  });

  it("draw events", () => {
    const machine: any = new Machine(newClass(), (machine: any) => {
      machine.state("parked");
      machine.state("idling");
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    });
    const io: any = new StringIO();
    machine.renderer.drawEvents({ machine: machine, io: io });
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("ignite");
    expect(io.string()).toContain("parked => idling");
  });

  it("draw if unless condition", () => {
    const machine: any = new Machine(newClass(), (machine: any) => {
      machine.state("parked");
      machine.state("idling");
      machine.event("ignite", (event: any) =>
        event.transition({ parked: "idling" }, { if: "isKeyInserted" }),
      );
    });
    const io: any = new StringIO();
    machine.renderer.drawEvents({ machine: machine, io: io });
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("ignite");
    expect(io.string()).toContain("parked => idling IF isKeyInserted");
  });

  it("draw state guards", () => {
    const machine: any = new Machine(newClass(), (machine: any) =>
      machine.event("fire", (event: any) =>
        event.transition(
          { loaded: "fired" },
          { ifState: { bay_doors: "open" }, unlessAllStates: { shields: "up", weapons: "safe" } },
        ),
      ),
    );
    const io: any = new StringIO();
    machine.renderer.drawEvents({ machine: machine, io: io });
    expect(io.string()).toContain(
      "loaded => fired IF_STATE bay_doors: open UNLESS_ALL_STATES shields: up, weapons: safe",
    );
  });

  it("draw blacklist matcher", () => {
    const machine: any = new Machine(newClass(), (machine: any) => {
      machine.state("parked");
      machine.state("idling");
      machine.event("turn_of", (event: any) =>
        event.transition({ from: event.all.except("parked"), to: "parked" }),
      );
    });
    const io: any = new StringIO();
    machine.renderer.drawEvents({ machine: machine, io: io });
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("turn_of");
    expect(io.string()).toContain("ALL EXCEPT parked => parked");
  });

  it("draw all and same matcher", () => {
    const machine: any = new Machine(newClass(), (machine: any) => {
      machine.state("parked");
      machine.state("idling");
      machine.event("wave", (event: any) => event.transition({ from: event.all, to: event.same }));
    });
    const io: any = new StringIO();
    machine.renderer.drawEvents({ machine: machine, io: io });
    expect(io.string()).toContain("Events:");
    expect(io.string()).toContain("wave");
    expect(io.string()).toContain("ALL => SAME");
  });
});
