import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(() => teardown(t));

describe("a scoped session loaded from a Marshal cookie", () => {
  it("answers a value an earlier request stored, as a plain property", async () => {
    await t.signInAsUser();
    await t.get("/users");
    await t.get("/");

    expect(Trails.application!.envConfig()["action_dispatch.cookies_serializer"]).toBeUndefined();
    const session = await (t.warden() as WardenProxy).session("user");
    expect(session.cart).toEqual("Cart");
  });
});
