import "@blazetrails/flipper";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { describe, expect, it } from "vitest";

describe("Generators.findByNamespace", () => {
  it.for([
    ["flipper:active-record", "Flipper::Generators::ActiveRecordGenerator"],
    ["flipper:setup", "Flipper::Generators::SetupGenerator"],
    ["flipper:update", "Flipper::Generators::UpdateGenerator"],
  ])("finds %s once the package is imported", async ([namespace, name]) => {
    expect((await Trails.Generators!.findByNamespace(namespace))?.name).toBe(name);
  });
});
