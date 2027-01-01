import { Logger } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Session } from "@blazetrails/rack-test";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Application, Trails } from "@blazetrails/trailties";
import { afterEach, describe, expect, it } from "vitest";
import "../../../lib/engine.js";
import { MessageVerifier } from "../../../lib/cloud/message-verifier.js";
import { Flipper } from "../../../lib/flipper.js";
import "../../spec-helper.js";
import { stubRequest } from "../../support/webmock.js";

describe("flipper/cloud/routes", () => {
  afterEach(() => {
    setEnv("FLIPPER_CLOUD_TOKEN", null);
    setEnv("FLIPPER_CLOUD_SYNC_SECRET", null);
    Trails.application = null;
  });

  it("loads Cloud when an initializer sets the token and the sync secret", async () => {
    stubRequest("GET", /flippercloud\.io/, { body: '{"features": {}}' });
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    const app = App.instance();
    app.config.eagerLoad = false;
    app.config.logger = new Logger(null);
    app.config.secretKeyBase = "secret";
    App.initializer("spec", { after: "load_config_initializers" }, () => {
      expect(Flipper.Cloud).toBeUndefined();
      setEnv("FLIPPER_CLOUD_TOKEN", "token");
      setEnv("FLIPPER_CLOUD_SYNC_SECRET", "secret");
    });
    await app.initializeBang();

    const verifier = new MessageVerifier({ secret: "secret" });
    const timestamp = Time.now();
    const header = verifier.header(verifier.generate("{}", timestamp), timestamp);
    const session = new Session(app.routes());
    const response = await session.post("/_flipper", "{}", {
      HTTP_FLIPPER_CLOUD_SIGNATURE: header,
    });
    expect(response.status).toBe(200);
  });
});
