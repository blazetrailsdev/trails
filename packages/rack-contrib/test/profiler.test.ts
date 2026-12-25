import { Lint, MockRequest, type RackApp } from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Profiler, type ProfilerOptions } from "../lib/contrib/profiler.js";
import { RubyProf } from "../lib/ruby-prof.js";
import { toA } from "./support/to-a.js";

describe("Rack::Profiler", () => {
  const app: RackApp = async (_env) => {
    Time.now();
    return [200, { "content-type": "text/plain" }, ["Oh hai der"]];
  };
  const request = MockRequest.envFor("/", { ":params": "profile=process_time" });

  function profiler(app: RackApp, options: ProfilerOptions = {}): Lint {
    return new Lint(new Profiler(app, options));
  }

  it("printer defaults to RubyProf::CallStackPrinter", () => {
    const profiler = new Profiler(null as never, {});
    expect(profiler["_printer"]).toBe(RubyProf.CallStackPrinter);
    expect(profiler["_times"]).toBe(1);
  });

  it("called multiple times via query params", async () => {
    const runs = 4;
    const req = MockRequest.envFor("/", {
      ":params": `profile=process_time&profiler_runs=${runs}`,
    });
    const body = (await profiler(app).call(req))[2];
    expect((await toA(body)).join("")).toMatch(new RegExp(`\\[${runs} calls, ${runs} total\\]`));
  });

  it("called more than the default maximum times via query params", async () => {
    const runs = 20;
    const req = MockRequest.envFor("/", {
      ":params": `profile=process_time&profiler_runs=${runs}`,
    });
    const body = (await profiler(app).call(req))[2];
    expect((await toA(body)).join("")).toMatch(/\[10 calls, 10 total\]/);
  });

  it("CallStackPrinter has content-type test/html", async () => {
    const headers = (await profiler(app, { printer: "callStack" }).call(request))[1];
    expect(headers).toEqualRuby({ "content-type": "text/html" });
  });

  it("FlatPrinter and GraphPrinter has content-type text/plain", async () => {
    for (const printer of ["flat", "graph"]) {
      const headers = (await profiler(app, { printer }).call(request))[1];
      expect(headers).toEqualRuby({ "content-type": "text/plain" });
    }
  });

  it("GraphHtmlPrinter has content-type text/html", async () => {
    const headers = (await profiler(app, { printer: "graphHtml" }).call(request))[1];
    expect(headers).toEqualRuby({ "content-type": "text/html" });
  });
});
