import "@blazetrails/trailties";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Application, Rake } from "@blazetrails/rake";
import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";
import "@blazetrails/state-machines-graphviz";
import { Trailtie } from "@blazetrails/state-machines-graphviz/tasks/trailtie";

describe("StateMachines::Trailtie", () => {
  const { application } = Rake;

  beforeEach(() => {
    Rake.application = new Application();
  });

  afterEach(() => {
    Rake.application = application;
  });

  it("loads the draw task into an app", async () => {
    expect(TrailsTrailtie.subclasses()).toContain(Trailtie);

    await Trailtie.instance().runTasksBlocks(null);

    expect(Rake.application!.lookup("state-machines:draw")).not.toBeNull();
  });
});
