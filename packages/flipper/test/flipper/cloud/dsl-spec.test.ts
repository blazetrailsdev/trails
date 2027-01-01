import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, describe, expect, it } from "vitest";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import { Configuration } from "../../../lib/cloud/configuration.js";
import { DSL } from "../../../lib/cloud/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import { stubRequest } from "../../support/webmock.js";

describe("Flipper::Cloud::DSL", () => {
  it("delegates everything to flipper instance", async () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    const cloudConfiguration = new Configuration({ token: "asdf", syncSecret: "tasty" });
    const dsl = new DSL(cloudConfiguration);
    expect(await dsl.features()).toEqualRuby(new Set());
    expect(await dsl.isEnabled("foo")).toBe(false);
  });

  it("delegates sync to cloud configuration", async () => {
    const stub = stubRequest(
      "GET",
      "https://www.flippercloud.io/adapter/features?exclude_gate_names=true",
      { body: '{"features": {}}' },
    );
    const cloudConfiguration = new Configuration({ token: "asdf", syncSecret: "tasty" });
    const dsl = new DSL(cloudConfiguration);
    await dsl.sync();
    expect(stub).toHaveBeenCalledWith(
      expect.objectContaining({ "flipper-cloud-token": "asdf" }),
      null,
    );
  });

  it("delegates sync_secret to cloud configuration", () => {
    stubRequest("GET", /flippercloud\.io/, { body: "{}" });

    const cloudConfiguration = new Configuration({ token: "asdf", syncSecret: "tasty" });
    const dsl = new DSL(cloudConfiguration);
    expect(dsl.syncSecret).toEqual("tasty");
  });

  describe("when sync_method is webhook", () => {
    let localAdapter: OperationLogger;
    let subject: DSL;

    beforeEach(() => {
      localAdapter = new OperationLogger(new Flipper.Adapters.Memory());
      const cloudConfiguration = new Configuration({
        token: "asdf",
        syncSecret: "tasty",
        localAdapter,
      });
      stubRequest("GET", /flippercloud\.io/, { body: "{}" });
      subject = new DSL(cloudConfiguration);
    });

    it("sends reads to local adapter", async () => {
      await subject.features();
      await subject.isEnabled("foo");
      expect(localAdapter.count("features")).toBe(2);
      expect(localAdapter.count("get")).toBe(1);
    });

    it("sends writes to cloud and local", async () => {
      const addStub = stubRequest("POST", "https://www.flippercloud.io/adapter/features", {
        body: "{}",
      });
      const enableStub = stubRequest(
        "POST",
        "https://www.flippercloud.io/adapter/features/foo/boolean",
        { body: "{}" },
      );

      await subject.enable("foo");

      expect(localAdapter.count("add")).toBe(1);
      expect(localAdapter.count("enable")).toBe(1);
      const headers = expect.objectContaining({ "flipper-cloud-token": "asdf" });
      expect(addStub).toHaveBeenCalledExactlyOnceWith(headers, expect.anything());
      expect(enableStub).toHaveBeenCalledExactlyOnceWith(headers, expect.anything());
    });
  });
});
