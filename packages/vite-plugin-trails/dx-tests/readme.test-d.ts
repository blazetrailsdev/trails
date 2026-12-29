import { trailsPlugin, type BuildTarget } from "@blazetrails/vite-plugin-trails";
import { describe, expectTypeOf, it } from "vitest";

describe("trailsPlugin", () => {
  it("answers a Vite plugin", () => {
    expectTypeOf(trailsPlugin({ target: "node" }).name).toEqualTypeOf<string>();
    expectTypeOf<BuildTarget>().toEqualTypeOf<"node" | "cloudflare-worker" | "serverless-lambda">();
    // @ts-expect-error the plugin builds for three targets
    trailsPlugin({ target: "deno" });
  });
});
