import { describe, expect, it } from "vitest";
import { RequestId } from "@blazetrails/actionpack";
import { Reloader } from "@blazetrails/activesupport";
import { Application, Trails } from "@blazetrails/trailties";
import { Middleware, RequestStore } from "../lib/index.js";

describe("RequestStore::Trailtie", () => {
  it("inserts the middleware after RequestId and clears the store once the reloader completes", async () => {
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    Trails.application!.config.eagerLoad = false;
    Trails.application!.config.secretKeyBase = "secret";
    await Trails.initializeBang();

    const klasses = Trails.application!.config.middleware as unknown as { klass: unknown }[];
    const names = [...(klasses as Iterable<{ klass: unknown }>)].map((m) => m.klass);
    expect(names[names.indexOf(RequestId) + 1]).toBe(Middleware);

    RequestStore.store.foo = 1;
    Reloader.check = () => true;
    await Reloader.wrap(() => {});
    Reloader.check = () => false;
    expect(RequestStore.store).toEqual({});
  });
});
