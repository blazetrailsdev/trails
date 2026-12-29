import { afterEach, describe, expect, it, vi } from "vitest";
import { TopLevel } from "@blazetrails/activesupport";
import { constDefined } from "@blazetrails/ruby-compat";
import { Runtime } from "@blazetrails/rack";
import { EnvironmentInquirer } from "@blazetrails/activesupport";
import { ViteAssets } from "@blazetrails/vite-assets";
import { Assets } from "../lib/assets.js";
import { Engine } from "../lib/engine.js";

describe("ViteTrails::Engine", () => {
  it("vite_trails.bootstrap sees Trails::Server once the server command loads", async () => {
    await import("../../trailties/lib/commands/server.js");
    expect(constDefined(TopLevel, "Trails::Server")).toBe(true);
  }, 60_000);

  describe("vite_trails.assets", () => {
    afterEach(() => vi.restoreAllMocks());

    it.each([
      ["development", false, true],
      ["production", false, false],
      ["production", true, true],
    ])(
      "in %s with autoBuild %s serves app/assets on request: %s",
      async (env, autoBuild, serves) => {
        vi.spyOn(ViteAssets, "config").mockReturnValue({ autoBuild } as never);
        vi.spyOn(TopLevel.Trails!, "env", "get").mockReturnValue(new EnvironmentInquirer(env));
        const load = vi.spyOn(Assets, "loadDigestedPaths").mockResolvedValue();
        const insertBefore = vi.fn();

        const initializer = (Engine.instance() as Engine).initializers.find(
          ({ name }) => name === "vite_trails.assets",
        )!;
        await initializer.run({ middleware: { insertBefore } });

        expect(insertBefore.mock.calls).toEqual(serves ? [[Runtime, Assets]] : []);
        expect(load).toHaveBeenCalledTimes(serves ? 0 : 1);
      },
    );
  });
});
