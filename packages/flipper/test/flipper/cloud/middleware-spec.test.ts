import { type RackApp, type RackEnv } from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import { Session } from "@blazetrails/rack-test";
import { JSON } from "@blazetrails/ruby-compat/json";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/cloud/dsl.js";
import { Cloud } from "../../../lib/cloud.js";
import { Flipper as FlipperModule } from "../../../lib/flipper.js";
import type { NamedProxy } from "../../../lib/named-proxy.js";
import { callWithoutRackInput } from "../../support/spec-helpers.js";
import { type StubbedResponse, stubRequest } from "../../support/webmock.js";

const Flipper = FlipperModule as typeof FlipperModule & { crossApp: NamedProxy };

const memoized = <T>(block: () => T): (() => T) => {
  let value: { current: T } | undefined;
  return () => (value ??= { current: block() }).current;
};

const buildCloud = (token: string, syncSecret: string): DSL =>
  Cloud.new({ token }, (config) => {
    config.localAdapter = new OperationLogger(new Flipper.Adapters.Memory());
    config.syncSecret = syncSecret;
  });

describe("Flipper::Cloud::Middleware", () => {
  let flipper: () => DSL;
  let envFlipper: () => DSL;
  let app: () => RackApp;
  let requestBody: () => string;
  let timestamp: () => Time;
  let signature: () => string;
  const responseBody = JSON.generate({ features: {} });
  const signatureHeaderValue = () => Cloud.MessageVerifier.header(signature(), timestamp());

  beforeEach(() => {
    flipper = memoized(() => buildCloud("regular", "regular_tasty"));
    envFlipper = memoized(() => buildCloud("env", "env_tasty"));
    app = () => Cloud.app(flipper());
    requestBody = memoized(() =>
      JSON.generate({
        environment_id: 1,
        webhook_id: 1,
        delivery_id: SecureRandom.uuid(),
        action: "sync",
      }),
    );
    timestamp = memoized(() => Time.now());
    signature = () =>
      new Cloud.MessageVerifier({ secret: flipper().syncSecret }).generate(
        requestBody(),
        timestamp(),
      );
  });

  const post = async (uri: string, body: string, env: RackEnv) =>
    await new Session(app()).post(uri, body, env);

  function stubRequestForToken(
    token: string,
    {
      status = 200,
      fromWebhook = false,
    }: { status?: StubbedResponse["status"] | "timeout"; fromWebhook?: boolean } = {},
  ) {
    const urlPattern = fromWebhook
      ? /^https:\/\/www\.flippercloud\.io\/adapter\/features\?(?=.*\bexclude_gate_names=true\b)(?=.*\b_cb=\d+\b)/
      : /^https:\/\/www\.flippercloud\.io\/adapter\/features\?(?=.*\bexclude_gate_names=true\b)/;

    const expected = { headers: { "flipper-cloud-token": token } };
    if (status === "timeout") {
      return stubRequest("GET", urlPattern, {
        with: expected,
        raise: new Net.OpenTimeout("execution expired"),
      });
    } else {
      return stubRequest("GET", urlPattern, { with: expected, status, body: responseBody });
    }
  }

  describe("when initializing middleware with flipper instance", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
    });

    it("uses instance to sync", async () => {
      Flipper.register("admins", () => false);
      Flipper.register("staff", () => false);
      Flipper.register("basic", () => false);
      Flipper.register("plus", () => false);
      Flipper.register("premium", () => false);

      const stub = stubRequestForToken("regular");
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      expect(JSON.parse(lastResponse.body)).toEqual({
        groups: [
          { name: "admins" },
          { name: "staff" },
          { name: "basic" },
          { name: "plus" },
          { name: "premium" },
        ],
      });
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("with a named Flipper instance", () => {
    beforeEach(() => {
      app = () => Cloud.app(Flipper.crossApp, { envKey: "flipper_cross_app" });
      signature = () =>
        new Cloud.MessageVerifier({ secret: "regular_tasty" }).generate(requestBody(), timestamp());

      Flipper.register("default_group", () => false);
      Flipper.configure((config) => {
        config.named("cross_app").default(() => flipper());
      });
      Flipper.crossApp.register("cross_app_group", () => true);
    });

    it("reports groups owned by the named instance", async () => {
      stubRequestForToken("regular");
      const webhookStub = stubRequestForToken("regular", { fromWebhook: true });

      const lastResponse = await post("/", requestBody(), {
        HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue(),
      });

      expect(lastResponse.status).toEqual(200);
      expect(JSON.parse(lastResponse.body)).toEqual({ groups: [{ name: "cross_app_group" }] });
      expect(webhookStub).toHaveBeenCalledOnce();
    });
  });

  describe("when signature is invalid", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
      signature = () =>
        new Cloud.MessageVerifier({ secret: "nope" }).generate(requestBody(), timestamp());
    });

    it("does not perform webhook sync", async () => {
      const webhookRegularStub = stubRequestForToken("regular", { fromWebhook: true });
      const pollRegularStub = stubRequestForToken("regular", { fromWebhook: false });
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(400);
      await vi.waitFor(() => expect(pollRegularStub).toHaveBeenCalled());
      expect(webhookRegularStub).not.toHaveBeenCalled();
    });
  });

  describe("when the request has no rack.input", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
    });

    it("does not perform webhook sync", async () => {
      const webhookRegularStub = stubRequestForToken("regular", { fromWebhook: true });
      stubRequestForToken("regular", { fromWebhook: false });

      const [status] = await callWithoutRackInput(app(), "/", {
        ":method": "POST",
        HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue(),
      });

      expect(status).toEqual(400);
      expect(webhookRegularStub).not.toHaveBeenCalled();
    });
  });

  describe("when signature timestamp is outside the tolerance", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
      timestamp = memoized(() => Time.now().minus(60 * 60) as Time);
    });

    it("rejects the replayed webhook without syncing", async () => {
      stubRequestForToken("regular");
      const stub = stubRequestForToken("regular", { fromWebhook: true });
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(400);
      expect(stub).not.toHaveBeenCalled();
    });
  });

  describe("when initialized with a custom signature tolerance", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper(), { signatureTolerance: 60 * 60 * 2 });
      timestamp = memoized(() => Time.now().minus(60 * 60) as Time);
    });

    it("uses the provided tolerance when verifying the webhook", async () => {
      stubRequestForToken("regular");
      const stub = stubRequestForToken("regular", { fromWebhook: true });
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      expect(stub).toHaveBeenCalledOnce();
    });
  });

  describe("when flipper cloud responds with 402", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
    });

    it("results in 402", async () => {
      Flipper.register("admins", () => false);
      Flipper.register("staff", () => false);
      Flipper.register("basic", () => false);
      Flipper.register("plus", () => false);
      Flipper.register("premium", () => false);

      const stub = stubRequestForToken("regular", { status: 402 });
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(402);
      expect(lastResponse.headers["flipper-cloud-response-error-class"]).toEqual(
        "Flipper::Adapters::Http::Error",
      );
      expect(lastResponse.headers["flipper-cloud-response-error-message"]).toContain(
        "Failed with status: 402",
      );
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("when flipper cloud responds with non-402 and non-2xx code", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
    });

    it("results in 500", async () => {
      Flipper.register("admins", () => false);
      Flipper.register("staff", () => false);
      Flipper.register("basic", () => false);
      Flipper.register("plus", () => false);
      Flipper.register("premium", () => false);

      const stub = stubRequestForToken("regular", { status: 503 });
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(500);
      expect(lastResponse.headers["flipper-cloud-response-error-class"]).toEqual(
        "Flipper::Adapters::Http::Error",
      );
      expect(lastResponse.headers["flipper-cloud-response-error-message"]).toContain(
        "Failed with status: 503",
      );
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("when flipper cloud responds with timeout", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
    });

    it("results in 500", async () => {
      Flipper.register("admins", () => false);
      Flipper.register("staff", () => false);
      Flipper.register("basic", () => false);
      Flipper.register("plus", () => false);
      Flipper.register("premium", () => false);

      const stub = stubRequestForToken("regular", { status: "timeout" });
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(500);
      expect(lastResponse.headers["flipper-cloud-response-error-class"]).toEqual(
        "Net::OpenTimeout",
      );
      expect(lastResponse.headers["flipper-cloud-response-error-message"]).toEqual(
        "execution expired",
      );
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("when initialized with flipper instance and flipper instance in env", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
      signature = () =>
        new Cloud.MessageVerifier({ secret: envFlipper().syncSecret }).generate(
          requestBody(),
          timestamp(),
        );
    });

    it("uses env instance to sync", async () => {
      const regularStub = stubRequestForToken("regular");
      const envStub = stubRequestForToken("env");
      const env = {
        HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue(),
        flipper: envFlipper(),
      };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      await vi.waitFor(() => expect(regularStub).toHaveBeenCalled());
      expect(envStub).toHaveBeenCalled();
    });
  });

  describe("when initialized without flipper instance but flipper instance in env", () => {
    beforeEach(() => {
      app = () => Cloud.app();
      signature = () =>
        new Cloud.MessageVerifier({ secret: envFlipper().syncSecret }).generate(
          requestBody(),
          timestamp(),
        );
    });

    it("uses env instance to sync", async () => {
      const stub = stubRequestForToken("env");
      const env = {
        HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue(),
        flipper: envFlipper(),
      };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("when initialized with env_key", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper(), { envKey: "flipper_cloud" });
      signature = () =>
        new Cloud.MessageVerifier({ secret: envFlipper().syncSecret }).generate(
          requestBody(),
          timestamp(),
        );
    });

    it("uses provided env key instead of default", async () => {
      stubRequestForToken("regular");
      stubRequestForToken("env");
      const regularWebhookStub = stubRequestForToken("regular", { fromWebhook: true });
      const envWebhookStub = stubRequestForToken("env", { fromWebhook: true });
      const env = {
        HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue(),
        flipper: flipper(),
        flipper_cloud: envFlipper(),
      };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      expect(envWebhookStub).toHaveBeenCalledOnce();
      expect(regularWebhookStub).not.toHaveBeenCalled();
    });
  });

  describe("when initializing lazily with a block", () => {
    beforeEach(() => {
      app = () => Cloud.app(() => flipper());
    });

    it("works", async () => {
      const stub = stubRequestForToken("regular");
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("when using older /webhooks path", () => {
    beforeEach(() => {
      app = () => Cloud.app(flipper());
    });

    it("uses instance to sync", async () => {
      Flipper.register("admins", () => false);
      Flipper.register("staff", () => false);
      Flipper.register("basic", () => false);
      Flipper.register("plus", () => false);
      Flipper.register("premium", () => false);

      const stub = stubRequestForToken("regular");
      const env = { HTTP_FLIPPER_CLOUD_SIGNATURE: signatureHeaderValue() };
      const lastResponse = await post("/webhooks", requestBody(), env);

      expect(lastResponse.status).toEqual(200);
      expect(JSON.parse(lastResponse.body)).toEqual({
        groups: [
          { name: "admins" },
          { name: "staff" },
          { name: "basic" },
          { name: "plus" },
          { name: "premium" },
        ],
      });
      expect(stub).toHaveBeenCalled();
    });
  });

  describe("Request method unsupported", () => {
    it("skips middleware", async () => {
      stubRequest("GET", /flippercloud\.io/, { body: "{}" });
      const lastResponse = await new Session(app()).get("/");
      expect(lastResponse.status).toEqual(404);
      expect(lastResponse.contentType).toEqual("application/json");
      expect(lastResponse.body).toEqual("{}");
    });
  });

  describe("Inspecting the built Rack app", () => {
    it("returns a String", () => {
      stubRequest("GET", /flippercloud\.io/, { body: "{}" });
      expect(rbInspect(Cloud.app(flipper()))).toEqual("Flipper::Cloud");
    });
  });
});
