import { MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { TimeZone } from "../lib/contrib/time-zone.js";

describe("Rack::TimeZone", () => {
  const app: RackApp = async (_env) => [200, {}, []];

  async function envAfter(headers: Record<string, string>): Promise<RackEnv> {
    const env = MockRequest.envFor("/", headers);
    await new TimeZone(app).call(env);
    return env;
  }

  it("turns the cookie's minutes behind UTC into seconds ahead of it", async () => {
    expect((await envAfter({ HTTP_COOKIE: "utc_offset=300" }))["rack.timezone.utc_offset"]).toBe(
      -18000,
    );
    expect((await envAfter({ HTTP_COOKIE: "utc_offset=-60" }))["rack.timezone.utc_offset"]).toBe(
      3600,
    );
    expect((await envAfter({ HTTP_COOKIE: "utc_offset=0" }))["rack.timezone.utc_offset"]).toBe(0);
  });

  it("sets nothing without the cookie", async () => {
    expect(await envAfter({})).not.toHaveProperty(["rack.timezone.utc_offset"]);
  });
});
