import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { describe, expect, it } from "vitest";
import "./test-helper.js";

describe("ApplicationTest", () => {
  async function authenticityToken(t: IntegrationTest): Promise<string> {
    await t.get("/token");
    return t.response.body as string;
  }

  it("request phrase not accessible via get", async ({ task }) => {
    const t = new IntegrationTest(task.name);
    await t.get("/auth/developer");

    expect(t.response.isNotFound).toBeTruthy();
  });

  it("request phrase without token via post", async ({ task }) => {
    const t = new IntegrationTest(task.name);
    await t.post("/auth/developer");
    await t.followRedirectBang();

    expect(t.response.body).toBe("ActionController::InvalidAuthenticityToken");
  });

  it("request phrase with bad token via post", async ({ task }) => {
    const t = new IntegrationTest(task.name);
    await t.post("/auth/developer", { params: { authenticity_token: "BAD_TOKEN" } });
    await t.followRedirectBang();

    expect(t.response.body).toBe("ActionController::InvalidAuthenticityToken");
  });

  it("request phrase with correct token via post", async ({ task }) => {
    const t = new IntegrationTest(task.name);
    await t.post("/auth/developer", { params: { authenticity_token: await authenticityToken(t) } });

    expect(t.response.isOk).toBeTruthy();
  });
});
