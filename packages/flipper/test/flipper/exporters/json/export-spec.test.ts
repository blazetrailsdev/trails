import { Set } from "@blazetrails/ruby-compat/set";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../../../lib/flipper.js";

const describedClass = Flipper.Exporters.Json.Export;

describe("Flipper::Exporters::Json::Export", () => {
  const contents = `{
  "version":1,
  "features":{
    "search":{"boolean":null,"groups":["admins","employees"],"actors":["User;1","User;100"],"percentage_of_actors":"10","percentage_of_time":"15"},
    "plausible":{"boolean":"true","groups":[],"actors":[],"percentage_of_actors":null,"percentage_of_time":null},
    "google_analytics":{"boolean":null,"groups":[],"actors":[],"percentage_of_actors":null,"percentage_of_time":null}
  }
}
`;
  const empty = {
    actors: new Set(),
    boolean: null,
    groups: new Set(),
    percentage_of_actors: null,
    percentage_of_time: null,
  };
  const features = {
    search: {
      actors: new Set(["User;1", "User;100"]),
      boolean: null,
      groups: new Set(["admins", "employees"]),
      percentage_of_actors: "10",
      percentage_of_time: "15",
    },
    plausible: { ...empty, boolean: "true" },
    google_analytics: empty,
  };

  it("can initialize", () => {
    const export_ = new describedClass({ contents });
    expect(export_.format).toEqual("json");
    expect(export_.version).toBe(1);
  });

  it("can initialize with version", () => {
    const export_ = new describedClass({ contents, version: 1 });
    expect(export_.version).toBe(1);
  });

  it("can build features from contents", () => {
    const export_ = new Flipper.Exporters.Json.Export({ contents });
    expect(export_.features()).toEqual(features);
  });

  it("can build an adapter from features", async () => {
    const export_ = new Flipper.Exporters.Json.Export({ contents });
    expect(export_.adapter).toBeInstanceOf(Flipper.Adapters.Memory);
    expect(await export_.adapter.getAll()).toEqual(features);
  });

  it("raises for invalid json", () => {
    const export_ = new describedClass({ contents: "bad contents" });
    expect(() => export_.features()).toThrow(Flipper.Exporters.Json.JsonError);
  });

  it("raises for missing features key", () => {
    const export_ = new describedClass({ contents: "{}" });
    expect(() => export_.features()).toThrow(Flipper.Exporters.Json.InvalidError);
  });
});
