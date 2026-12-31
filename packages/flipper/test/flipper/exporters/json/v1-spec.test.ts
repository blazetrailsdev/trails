import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it } from "vitest";
import type { GatesHash } from "../../../../lib/adapter.js";
import { Flipper } from "../../../../lib/flipper.js";

const { V1 } = Flipper.Exporters.Json;

describe("Flipper::Exporters::Json::V1", () => {
  let subject: InstanceType<typeof V1>;

  beforeEach(() => {
    subject = new V1();
  });

  it("has a version number", async () => {
    const adapter = new Flipper.Adapters.Memory();
    const export_ = await subject.call(adapter);
    const data = JSON.parse(export_.contents as string);
    expect(data["version"]).toEqual(1);
  });

  it("exports features and gates", async () => {
    const adapter = new Flipper.Adapters.Memory();
    const flipper = Flipper.new(adapter);
    await flipper.enablePercentageOfActors("search", 10);
    await flipper.enablePercentageOfTime("search", 15);
    await flipper.enableActor("search", new Flipper.Actor("User;1"));
    await flipper.enableActor("search", new Flipper.Actor("User;100"));
    await flipper.enableGroup("search", "admins");
    await flipper.enableGroup("search", "employees");
    await flipper.enable("plausible");
    await flipper.disable("google_analytics");

    const export_ = await subject.call(adapter);

    expect(export_.features()).toEqual({
      google_analytics: {
        actors: new Set(),
        boolean: null,
        expression: null,
        groups: new Set(),
        percentage_of_actors: null,
        percentage_of_time: null,
      },
      plausible: {
        actors: new Set(),
        boolean: "true",
        expression: null,
        groups: new Set(),
        percentage_of_actors: null,
        percentage_of_time: null,
      },
      search: {
        actors: new Set(["User;1", "User;100"]),
        boolean: null,
        expression: null,
        groups: new Set(["admins", "employees"]),
        percentage_of_actors: "10",
        percentage_of_time: "15",
      },
    });
  });

  it("does not mutate adapter data while exporting", async () => {
    const adapter = new Flipper.Adapters.Memory();
    const flipper = Flipper.new(adapter);
    await flipper.enableActor("search", new Flipper.Actor("User;1"));
    await flipper.enableGroup("search", "admins");

    const before = await adapter.getAll();

    await subject.call(adapter);

    expect(await adapter.getAll()).toEqual(before);
    const gates = async (): Promise<GatesHash> => (await adapter.getAll())["search"];
    expect((await gates()).actors).toBeInstanceOf(Set);
    expect((await gates()).groups).toBeInstanceOf(Set);
  });
});
