import { Time } from "@blazetrails/date";
import { Session } from "@blazetrails/rack-test";
import { JSON } from "@blazetrails/ruby-compat/json";
import { ReadTimeout } from "@blazetrails/ruby-compat/net/protocol";
import { beforeEach, describe, expect, it } from "vitest";
import type { DSL } from "../../../lib/cloud/dsl.js";
import { type CloudAppOptions, Cloud } from "../../../lib/cloud.js";
import { Flipper } from "../../../lib/flipper.js";
import { stubRequest } from "../../support/webmock.js";

const SYNC =
  /^https:\/\/www\.flippercloud\.io\/adapter\/features\?exclude_gate_names=true&_cb=\d+$/;
const FEATURES = "https://www.flippercloud.io/adapter/features?exclude_gate_names=true";
const SYNCED = JSON.generate({
  features: [{ key: "search", gates: [{ key: "boolean", value: true }] }],
});

describe("Flipper::Cloud::Middleware", () => {
  let flipper: DSL;
  const payload = JSON.generate({ action: "sync", name: "café" });

  beforeEach(() => {
    stubRequest("GET", FEATURES, { body: JSON.generate({ features: [] }) });
    flipper = Cloud.new({ token: "regular", syncSecret: "tasty" });
  });

  const post = async (
    { secret = "tasty", age = 0, path = "/" } = {},
    options: CloudAppOptions = {},
  ) => {
    const timestamp = Time.now().minus(age) as Time;
    const verifier = new Cloud.MessageVerifier({ secret });
    const header = verifier.header(verifier.generate(payload, timestamp), timestamp);
    return await new Session(Cloud.app(flipper, options)).post(path, payload, {
      HTTP_FLIPPER_CLOUD_SIGNATURE: header,
    });
  };

  it.each(["/", "/webhooks", "/webhooks/"])("syncs on a signed POST to %s", async (path) => {
    Flipper.register("admins", () => false);
    const sync = stubRequest("GET", SYNC, { body: SYNCED });
    const response = await post({ path });
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ groups: [{ name: "admins" }] });
    expect(sync).toHaveBeenCalledOnce();
    expect(await flipper.isEnabled("search")).toBe(true);
  });

  it("rejects a wrong signature, and one older than signatureTolerance", async () => {
    const sync = stubRequest("GET", SYNC, { body: SYNCED });
    expect((await post({ secret: "wrong" })).status).toBe(400);
    expect((await post({ age: 301 })).status).toBe(400);
    expect((await post({ age: 30 }, { signatureTolerance: 10 })).status).toBe(400);
    expect(sync).not.toHaveBeenCalled();
    expect((await post({ age: 30 })).status).toBe(200);
    expect((await post({ age: 301 }, { signatureTolerance: null })).status).toBe(200);
  });

  it("rejects a request with no signature", async () => {
    expect((await new Session(Cloud.app(flipper)).post("/", payload)).status).toBe(400);
  });

  it.each([
    [402, 402],
    [503, 500],
  ] as const)("answers a %i from Cloud with %i", async (status, expected) => {
    stubRequest("GET", SYNC, { status, body: JSON.generate({ message: "no" }) });
    const response = await post();
    expect(response.status).toBe(expected);
    expect(response.headers["flipper-cloud-response-error-class"]).toBe(
      "Flipper::Adapters::Http::Error",
    );
    expect(response.headers["flipper-cloud-response-error-message"]).toContain(
      `Failed with status: ${status}`,
    );
  });

  it("answers 500 when the sync raises", async () => {
    stubRequest("GET", SYNC, { raise: new ReadTimeout() });
    const response = await post();
    expect(response.status).toBe(500);
    expect(response.headers["flipper-cloud-response-error-message"]).toBe("Net::ReadTimeout");
  });

  it("answers 404 to any other request", async () => {
    expect((await new Session(Cloud.app(flipper)).get("/")).status).toBe(404);
    expect((await post({ path: "/other" })).status).toBe(404);
  });
});

describe("Flipper::Cloud::DSL (trails)", () => {
  beforeEach(() => {
    stubRequest("GET", FEATURES, { body: JSON.generate({ features: [] }) });
  });

  it("sets memoize on the DSL it delegates to", () => {
    const dsl = Cloud.new({ token: "regular", syncSecret: "tasty" });
    dsl.memoize = true;
    expect(dsl.isMemoizing()).toBe(true);
    dsl.memoize = false;
    expect(dsl.isMemoizing()).toBe(false);
  });

  it("inspects as its class, not the class it delegates to", () => {
    const dsl = Cloud.new({ token: "regular", syncSecret: "tasty" });
    expect(dsl.inspect()).toMatch(
      /^#<Flipper::Cloud::DSL:0x[0-9a-f]+ @cloud_configuration=.*, flipper=#<Flipper::DSL/,
    );
  });
});

describe("Flipper::Cloud::MessageVerifier (trails)", () => {
  it("builds its header through a subclass's own class method", () => {
    class Custom extends Cloud.MessageVerifier {
      static override header(signature: string): string {
        return `custom ${signature}`;
      }
    }
    expect(new Custom({ secret: "tasty" }).header("abc", Time.now())).toBe("custom abc");
  });
});
