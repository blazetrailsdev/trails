import { Open3 } from "@blazetrails/ruby-compat/open3";
import { Trails } from "@blazetrails/trailties";
import { describe, expect, it } from "vitest";
import "../test-helper.ts";

const routes = async (environment: string) => {
  const [output, status] = await Open3.capture2e(
    { TRAILS_ENV: environment, SECRET_KEY_BASE: "a".repeat(64) },
    `"${Trails.root()!.join("bin/trails")}" routes`,
  );
  expect(status.isSuccess(), output).toBe(true);
  return output;
};

describe("ProductionTest", () => {
  it("draws the demo buttons' routes, all POST, outside production only", async () => {
    const [test, production] = await Promise.all([routes("test"), routes("production")]);

    const demo = test.split("\n").filter((line) => line.includes("/demo/"));
    expect(demo).toHaveLength(10);
    for (const line of demo) expect(line).toMatch(/ POST +\/demo\//);

    expect(production).toContain("/users/sign-in");
    expect(production).not.toContain("demo");

    expect(test).toContain("/users/auth/developer");
    expect(production).not.toContain("/users/auth");
  }, 60_000);
});
