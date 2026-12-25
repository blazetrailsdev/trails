import { MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { describe, expect, it } from "vitest";
import { Profiler, type ProfilerOptions } from "../lib/contrib/profiler.js";
import { RubyProf } from "../lib/ruby-prof.js";
import { toA } from "./support/to-a.js";

function profiledWork(): number {
  let sum = 0;
  for (let i = 0; i < 300_000; i++) sum += Math.sqrt(i);
  return sum;
}

function unprofiledWork(): void {}

const app: RackApp = async (_env) => {
  profiledWork();
  return [200, {}, ["Oh hai der"]];
};

function envFor(profile: string, path = "/"): RackEnv {
  return MockRequest.envFor(path, { ":params": { profile } });
}

async function output(profile: string, options: ProfilerOptions): Promise<string> {
  const [, , body] = await new Profiler(app, options).call(envFor(profile));
  return (await toA(body)).join("");
}

describe("Rack::Profiler", () => {
  it.each(["process_time", "wall_time"])(
    "measures the functions a request calls in %s",
    async (mode) => {
      const text = await output(mode, { printer: "flat", times: 3 });
      expect(text).toContain(`Measure Mode: ${mode}`);
      expect(text).toMatch(/\s3\s+profiler\.trails\.test#profiledWork\s/);
      expect(text).not.toContain("unprofiledWork");
      unprofiledWork();
    },
  );

  it("prints callers and callees as a graph", async () => {
    expect(await output("process_time", { printer: "graph", times: 2 })).toMatch(
      /profiler\.trails\.test#profiledWork/,
    );
    expect(await output("process_time", { printer: "graphHtml", times: 2 })).toMatch(
      /<html>.*profiler\.trails\.test#profiledWork/s,
    );
  });

  it("passes the request through without the profile parameter", async () => {
    const [status, , body] = await new Profiler(app).call(MockRequest.envFor("/"));
    expect(status).toBe(200);
    expect(await toA(body)).toEqual(["Oh hai der"]);
  });

  it("writes an unknown mode to rack.errors and answers with the app's response", async () => {
    const errors = new StringIO();
    const env = { ...envFor("memory"), "rack.errors": errors };
    const [, , body] = await new Profiler(app).call(env);
    expect(await toA(body)).toEqual(["Oh hai der"]);
    expect(errors.string()).toMatch(/^Invalid RubyProf measure_mode: memory\. Use one of /);
  });

  it("falls back to the flat printer for an unknown one", () => {
    expect(new Profiler(app, { printer: "nope" })["_printer"]).toBe(RubyProf.FlatPrinter);
    expect(new Profiler(app, { printer: RubyProf.GraphPrinter })["_printer"]).toBe(
      RubyProf.GraphPrinter,
    );
  });

  it("names a call tree download after the request, whose printer takes no output", async () => {
    const profiler = new Profiler(app, { printer: "callTree" });
    const headers = profiler["headers"](
      profiler["_printer"],
      envFor("wall_time", "/a/b"),
      "wall_time",
    );
    expect(hashAref(headers, "content-disposition")).toBe(
      'attachment; filename="b.wall_time.tree"',
    );
    await expect(profiler.call(envFor("wall_time"))).rejects.toThrow(
      "wrong number of arguments (given 1, expected 0)",
    );
  });

  it("counts allocations", async () => {
    const small = async (): Promise<number> =>
      Array.from({ length: 500 }, (_, i) => ({ i })).length;
    const result = await new RubyProf.Profile({ measureMode: RubyProf.ALLOCATIONS }).profile(small);
    const io = new StringIO();
    new RubyProf.FlatPrinter(result).print(io);
    expect(io.string()).toContain("Measure Mode: allocations");
    expect(result.threads[0].totalTime).toBeGreaterThan(500);
  });

  it("divides a function's calls among its callers", async () => {
    const shared = (n: number): number => {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += Math.sqrt(i);
      return sum;
    };
    const often = (): number => shared(3_000_000) + shared(3_000_000) + shared(3_000_000);
    const once = (): number => shared(3_000_000);
    const result = await new RubyProf.Profile().profile(() => often() + once());
    const method = result.threads[0].methods.find(({ methodName }) => methodName === "shared")!;
    const callers = method.callTrees.callers();
    expect(callers.map(({ parent }) => parent!.target.methodName).sort()).toEqual([
      "often",
      "once",
    ]);
    expect(method.called).toBe(4);
    expect(callers.reduce((sum, { called }) => sum + called, 0)).toBe(4);
    expect(callers.every(({ called }) => called >= 1)).toBe(true);
  });

  it("refuses a second profile inside a first", async () => {
    const profile = new RubyProf.Profile();
    await expect(profile.profile(() => profile.profile(() => {}))).rejects.toThrow(
      "RubyProf.start was already called",
    );
    expect(profile.isRunning()).toBe(false);
  });
});
