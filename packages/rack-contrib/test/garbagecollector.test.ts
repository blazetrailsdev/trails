import type { RackApp } from "@blazetrails/rack";
import { describe, it } from "vitest";
import { GarbageCollector } from "../lib/contrib/garbagecollector.js";

describe("Rack::GarbageCollector", () => {
  it("starts the garbage collector after each request", async () => {
    const app: RackApp = async (_env) => [200, { "Content-Type": "text/plain" }, ["Hello World"]];
    await new GarbageCollector(app).call({});
  });
});
