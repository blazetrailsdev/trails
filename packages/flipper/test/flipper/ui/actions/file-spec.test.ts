import type { RackApp } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp, buildFlipper } from "../../../support/spec-helpers.js";

describe("Flipper::UI::Actions::File", () => {
  let app: RackApp;
  let session: Session;

  beforeEach(() => {
    app = buildApp(buildFlipper());
    session = new Session(app);
  });

  describe("GET /images/logo.png", () => {
    beforeEach(async () => {
      await session.get("/images/logo.png");
    });

    it("responds with 200", () => {
      expect(session.lastResponse().status).toBe(200);
    });
  });

  describe("GET /css/application.css", () => {
    beforeEach(async () => {
      await session.get("/css/application.css");
    });

    it("responds with 200", () => {
      expect(session.lastResponse().status).toBe(200);
    });
  });
});
