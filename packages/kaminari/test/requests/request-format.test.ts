import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import "../test-helper.js";
import { User } from "../fake-app/active-record/models.js";

describe("RenderingWithFormatOptionTest", () => {
  let t: IntegrationTest;

  beforeEach(async ({ task }) => {
    await User.createBang({ name: "user1" });
    t = new IntegrationTest(task.name);
    await t.beforeSetup();
  });

  afterEach(async () => {
    await User.deleteAll();
  });

  it("Make sure that kaminari doesn't affect the format", async () => {
    await t.get("/users/index_text.text");

    expect(t.response.status).toBe(200);
    expect(t.response.body.includes("partial1")).toBeTruthy();
    expect(t.response.body.includes("partial2")).toBeTruthy();
  });
});
