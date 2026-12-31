import { Builder, type RackApp, type RackEnv } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import { SetupEnv } from "../../../lib/middleware/setup-env.js";
import "../../spec-helper.js";
import { buildFlipper } from "../../support/spec-helpers.js";

describe("Flipper::Middleware::SetupEnv", () => {
  let flipper: DSL;
  beforeEach(() => {
    flipper = buildFlipper();
  });

  function buildApp(...args: unknown[]): RackApp {
    const app = async (env: RackEnv) => [
      200,
      { "content-type": "text/html" },
      [String(rbObjId(env["flipper"]))],
    ];
    const builder = new Builder();
    builder.use(SetupEnv, ...args);
    builder.run(app);
    return builder.toApp() as RackApp;
  }

  describe("with flipper instance", () => {
    it("sets flipper in env", async () => {
      const lastResponse = await new Session(buildApp(flipper)).get("/");
      expect(lastResponse.body).toEqual(String(rbObjId(flipper)));
    });
  });

  describe("with block that returns flipper instance", () => {
    it("sets flipper in env", async () => {
      const lastResponse = await new Session(buildApp(() => flipper)).get("/");
      expect(lastResponse.body).toEqual(String(rbObjId(flipper)));
    });
  });

  describe("when env already has flipper setup", () => {
    it("leaves env flipper alone", async () => {
      const envFlipper = buildFlipper();
      const lastResponse = await new Session(buildApp(flipper)).get(
        "/",
        {},
        { flipper: envFlipper },
      );
      expect(lastResponse.body).toEqual(String(rbObjId(envFlipper)));
    });
  });

  describe("when flipper instance or block are nil but env flipper is configured", () => {
    it("can use env flipper", async () => {
      const envFlipper = buildFlipper();
      const lastResponse = await new Session(buildApp()).get("/", {}, { flipper: envFlipper });
      expect(lastResponse.body).toEqual(String(rbObjId(envFlipper)));
    });
  });

  describe("when flipper instance or block are nil and default Flipper is configured", () => {
    it("can use env flipper", async () => {
      Flipper.configure((config) => config.default(() => flipper));
      const lastResponse = await new Session(buildApp()).get("/", {}, {});
      expect(lastResponse.body).toEqual(String(rbObjId(Flipper)));
    });
  });
});
