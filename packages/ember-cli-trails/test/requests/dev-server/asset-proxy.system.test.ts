import "../../trails-helper.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { Trails } from "@blazetrails/trailties";
import { stopDevServer, isWithoutViteBlueprint } from "../../support/dev-server.js";
import type {} from "@blazetrails/vitest-matchers";

describe("Request an asset from an app served by its development server", () => {
  let t: IntegrationTest;

  afterAll(stopDevServer);

  beforeEach((context) => {
    context.skip(
      isWithoutViteBlueprint(),
      "The development server requires the Vite-based blueprint",
    );
    t = new IntegrationTest(context.task.name);
    t.app = Trails.application!;
  });

  it("proxies the request to the development server", async () => {
    await t.get("/dev-server/assets/logo.png");

    expect(t.response.status).toBe(200);
    expect(t.response.mediaType).toBe("image/png");
    expect(t.response.body.length).toBe(logoSize());
  });

  it("forwards the query string", async () => {
    await t.get("/dev-server/assets/logo.png", { params: { v: "1" } });

    expect(t.response.status).toBe(200);
    expect(t.response.mediaType).toBe("image/png");
  });

  it("responds to `HEAD` requests without a body", async () => {
    await t.head("/dev-server/assets/logo.png");

    expect(t.response.status).toBe(200);
    expect(t.response.mediaType).toBe("image/png");
    expect(t.response.body).toBeEmpty();
  });

  it("rejects verbs that the development server does not serve assets for", async () => {
    await t.post("/dev-server/assets/logo.png");

    expect(t.response.status).toBe(405);
    expect(t.response.headers.get("allow")).toBe("GET, HEAD, OPTIONS");
  });

  function logoSize(): number {
    return Trails.root()!.join("my-app-dev-server", "public", "assets", "logo.png").size();
  }
});
