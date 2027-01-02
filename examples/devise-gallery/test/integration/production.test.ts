import { Open3 } from "@blazetrails/ruby-compat/open3";
import { Trails } from "@blazetrails/trailties";
import { describe, expect, it } from "vitest";
import "../test-helper.ts";

const routes = async (environment: string, keys = {}) => {
  const [output, status] = await Open3.capture2e(
    { TRAILS_ENV: environment, SECRET_KEY_BASE: "a".repeat(64), ...keys },
    `"${Trails.root()!.join("bin/trails")}" routes`,
  );
  expect(status.isSuccess(), output).toBe(true);
  return output;
};

describe("ProductionTest", () => {
  it("draws the demo buttons' routes, all POST, outside production only", async () => {
    const [test, production] = await Promise.all([routes("test"), routes("production")]);

    const demo = test.split("\n").filter((line) => line.includes("/demo/"));
    expect(demo).toHaveLength(12);
    for (const line of demo) expect(line).toMatch(/ POST +\/demo\//);

    expect(production).toContain("/users/sign-in");
    expect(production).not.toContain("demo");

    expect(test).toContain("/users/auth/developer");
    expect(production).not.toContain("/users/auth");
    expect(production).not.toContain("/everythings/auth");
  }, 60_000);

  it("has the everything account's provider in production once both its keys are set", async () => {
    const [both, one] = await Promise.all([
      routes("production", { GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" }),
      routes("production", { GITHUB_CLIENT_ID: "id" }),
    ]);
    expect(both).toContain("/everythings/auth/github/callback");
    expect(both).not.toMatch(/everythings\/auth\/(?!github)/);
    expect(one).not.toContain("/everythings/auth");
  }, 60_000);
});
